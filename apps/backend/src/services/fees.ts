import type { Board, CoursePricing, FeeRecord, FeeStatus, Prisma } from "@dd/db";
import { courseTitle, formatINR, type Grade, isOlympiadSubject, isUnitPriced, monthKey, monthLabel } from "@dd/shared/domain";
import { db } from "../lib/db";

type Tx = Prisma.TransactionClient;

/**
 * Monthly fees. Each active student gets one FeeRecord per month ("YYYY-MM") listing the
 * charges: every active enrolment's course fee (or the per-student override), plus one-time
 * and competition charges added during the month. `paid` = verified payments applied to it.
 * Status: Paid completely / Paid partially (balance used in reminders) / Unpaid, unless an
 * admin set a manual status.
 */
/**
 * The status of a month's fee. A manual status wins. With no fee lines the month is NOT_ALLOCATED,
 * unless money was paid anyway (then PAID). Otherwise paid in full, part paid, or unpaid.
 */
export const deriveStatus = (total: number, paid: number, override: FeeStatus | null): FeeStatus => {
  if (override) return override;
  if (total === 0) return paid > 0 ? "PAID" : "NOT_ALLOCATED";
  if (paid >= total) return "PAID";
  return paid > 0 ? "PARTIAL" : "UNPAID";
};

export const balanceOf = (r: Pick<FeeRecord, "totalDue" | "paid">) => Math.max(0, r.totalDue - r.paid);

/**
 * What a course charges per month. FLAT courses charge the fee once. PER_SUBJECT charges the fee
 * for each subject; PER_HOUR charges the rate for each hour registered.
 */
export const chargeAmount = (pricing: CoursePricing, monthlyFee: number, units: number) => (isUnitPriced(pricing) ? monthlyFee * units : monthlyFee);

/**
 * The subjects of a course that a student takes, for its charge line. A course with a subject list for
 * the grade shows the student's subjects from that list; hourly courses show their academic subjects;
 * Olympiad shows its own subjects.
 */
export function courseSubjectsFor(course: { pricing: CoursePricing; category: string; gradeSubjects: unknown }, grade: Grade, studentSubjects: string[]): string[] {
  const list = (course.gradeSubjects as Partial<Record<string, string[]>> | null)?.[grade];
  if (list?.length) return studentSubjects.filter((s) => list.includes(s));
  if (course.pricing === "PER_HOUR") return studentSubjects.filter((s) => !isOlympiadSubject(s));
  if (course.category === "OLYMPIAD") return studentSubjects.filter((s) => isOlympiadSubject(s));
  return [];
}

/**
 * The detail line of a charge: "4 subjects × ₹1,000 · Maths, English, Science, Tamil", "6 hours × ₹500 · Maths, English",
 * or just the subject names for a flat course. Null when there is nothing to say.
 */
export function enrolmentDetail(pricing: CoursePricing, units: number, monthlyFee: number, subjects: string[]): string | null {
  const names = subjects.length ? subjects.join(", ") : null;
  if (pricing === "PER_SUBJECT") return [`${units} ${units === 1 ? "subject" : "subjects"} × ${formatINR(monthlyFee)}`, names].filter(Boolean).join(" · ");
  if (pricing === "PER_HOUR") return units ? [`${units} ${units === 1 ? "hour" : "hours"} × ${formatINR(monthlyFee)}`, names].filter(Boolean).join(" · ") : "No hours registered yet";
  return names;
}

/** The label, detail and standard amount of one course charge for a student in a grade (what the fee page shows). */
export function courseLine(
  course: { name: string; category: string; pricing: CoursePricing; boards: readonly Board[]; monthlyFee: number; gradeSubjects: unknown; isMandatory: boolean },
  grade: Grade,
  units: number,
  studentSubjects: string[],
) {
  const subjects = courseSubjectsFor(course, grade, studentSubjects);
  return {
    label: courseTitle(course, grade),
    detail: enrolmentDetail(course.pricing, units, course.monthlyFee, subjects) ?? (course.isMandatory ? "Core course" : null),
    base: chargeAmount(course.pricing, course.monthlyFee, units),
  };
}

/** The subject names a student takes (roster subjects), A to Z. */
export async function studentSubjectNames(studentId: string, tx: Tx = db()): Promise<string[]> {
  return (await tx.studentSubject.findMany({ where: { studentId }, select: { subject: true }, orderBy: { subject: "asc" } })).map((x) => x.subject);
}

/**
 * The units a course bills for a student. PER_SUBJECT: their academic subjects (at least 1; olympiad
 * subjects bill their own flat course). PER_HOUR: the hours registered across their academic subjects
 * (may be 0). FLAT: 1.
 */
export async function billableUnits(studentId: string, pricing: CoursePricing, tx: Tx = db()): Promise<number> {
  if (pricing === "FLAT") return 1;
  const subjects = await tx.studentSubject.findMany({ where: { studentId }, select: { subject: true, hoursPerMonth: true } });
  const academic = subjects.filter((x) => !isOlympiadSubject(x.subject));
  if (pricing === "PER_HOUR") return academic.reduce((n, x) => n + (x.hoursPerMonth ?? 0), 0);
  return Math.max(1, academic.length);
}

/**
 * Sets the units of a student's per-subject and per-hour enrolments from their subjects, so the
 * charge follows the subjects the student takes. Call inside the transaction that changes them.
 */
export async function syncEnrolmentUnits(studentId: string, tx: Tx = db()): Promise<void> {
  const unitPriced = await tx.enrolment.findMany({
    where: { studentId, endedAt: null, course: { pricing: { in: ["PER_SUBJECT", "PER_HOUR"] } } },
    include: { course: { select: { pricing: true } } },
  });
  for (const e of unitPriced) {
    const units = await billableUnits(studentId, e.course.pricing, tx);
    if (e.units !== units) await tx.enrolment.update({ where: { id: e.id }, data: { units } });
  }
}

/** Course charges for a student from their active enrolments. */
async function courseCharges(studentId: string, tx: Tx) {
  const [student, enrolments, subjects] = await Promise.all([
    tx.student.findUniqueOrThrow({ where: { id: studentId }, select: { grade: true } }),
    tx.enrolment.findMany({ where: { studentId, endedAt: null }, include: { course: true }, orderBy: { startedAt: "asc" } }),
    studentSubjectNames(studentId, tx),
  ]);
  return enrolments.map((e) => {
    // PER_SUBJECT courses bill the monthly rate for each subject the student takes.
    const line = courseLine(e.course, student.grade, e.units, subjects);
    const overridden = e.feeOverride !== null && e.feeOverride !== line.base;
    return {
      type: overridden ? ("OVERRIDE" as const) : ("COURSE" as const),
      label: line.label,
      detail: overridden ? `${formatINR(line.base)} → ${formatINR(e.feeOverride!)} override${e.overrideReason ? ` (${e.overrideReason})` : ""}` : line.detail,
      amount: overridden ? e.feeOverride! : line.base,
      courseId: e.course.id,
    };
  });
}

/** Recomputes total, paid and status from the charges and verified payments. */
export async function recalc(recordId: string, tx: Tx = db()) {
  const [charges, paid, record] = await Promise.all([
    tx.feeCharge.aggregate({ where: { recordId }, _sum: { amount: true } }),
    tx.payment.aggregate({ where: { recordId, status: "VERIFIED" }, _sum: { amount: true } }),
    tx.feeRecord.findUniqueOrThrow({ where: { id: recordId }, select: { statusOverride: true } }),
  ]);
  const totalDue = charges._sum.amount ?? 0;
  const paidSum = paid._sum.amount ?? 0;
  return tx.feeRecord.update({
    where: { id: recordId },
    data: { totalDue, paid: paidSum, status: deriveStatus(totalDue, paidSum, record.statusOverride) },
  });
}

/** The student's record for a month, created (with charges) if missing. */
export async function ensureRecord(studentId: string, month: string, tx: Tx = db()) {
  const existing = await tx.feeRecord.findUnique({ where: { studentId_month: { studentId, month } } });
  if (existing) return existing;
  const charges = await courseCharges(studentId, tx);
  const totalDue = charges.reduce((s, c) => s + c.amount, 0);
  const record = await tx.feeRecord.create({
    data: {
      studentId,
      month,
      totalDue,
      status: deriveStatus(totalDue, 0, null),
      charges: { create: charges },
      events: { create: { text: `${monthLabel(month).split(" ")[0]} fee generated`, actor: "System", amount: totalDue, kind: "generated" } },
    },
  });
  return record;
}

/**
 * Makes sure every active student with at least one course has a record for `month`
 * (only for the current or past months). Safe to call repeatedly.
 */
export async function ensureMonth(month = monthKey()) {
  if (month > monthKey()) return 0;
  const missing = await db().student.findMany({
    where: { status: "ACTIVE", enrolments: { some: { endedAt: null } }, feeRecords: { none: { month } } },
    select: { id: true },
  });
  for (const s of missing) {
    await db()
      .$transaction((tx) => ensureRecord(s.id, month, tx))
      .catch(() => undefined); // a parallel request may have created it
  }
  return missing.length;
}

/** Monthly total a student would pay with these course ids (registration / enrolment-change previews). */
export async function monthlyTotalFor(courseIds: string[], overrides: Map<string, number> = new Map()) {
  if (!courseIds.length) return 0;
  const courses = await db().course.findMany({ where: { id: { in: courseIds } }, select: { id: true, monthlyFee: true } });
  return courses.reduce((s, c) => s + (overrides.get(c.id) ?? c.monthlyFee), 0);
}

/** "Paid partially · ₹1,750" for audit chips. */
export const statusChip = (status: FeeStatus, paid: number) =>
  status === "PAID" ? "Paid completely" : status === "PARTIAL" ? `Paid partially · ${formatINR(paid)}` : status === "NOT_ALLOCATED" ? "No fee allocated" : "Unpaid";
