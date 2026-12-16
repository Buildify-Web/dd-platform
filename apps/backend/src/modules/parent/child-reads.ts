import type { Grade, PaymentStatus, Prisma } from "@dd/db";
import { attendanceStatusLabel, feeStatusLabel, formatINR, istDate, monthKey, monthLabel, paymentMethodLabel } from "@dd/shared/domain";
import { type Request, Router } from "express";
import * as z from "zod";
import { addDays, addMonths, dbDate, istWeekday, monthBounds, todayIst, ymd } from "../../lib/dates";
import { db } from "../../lib/db";
import { badRequest, notFound } from "../../lib/errors";
import { actor } from "../../middleware/auth";
import { parseQuery, zDate, zId, zMonth } from "../../middleware/validate";
import { balanceOf, ensureRecord } from "../../services/fees";
import { parseClassKey } from "../../services/attendance";
import { signFileToken } from "../../services/files";
import { classKey } from "../../services/scope";
import { pct } from "../common";

/** Course names for the courses in these class keys (a class label falls back to the course name). */
async function courseNames(keys: string[]) {
  const ids = [...new Set(keys.map((k) => parseClassKey(k)?.courseId).filter((x): x is string => !!x))];
  if (!ids.length) return new Map<string, string>();
  return new Map((await db().course.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]));
}

/**
 * Parent read routes for one child (Phase 3). Mounted under /v1/parent, which already requires the
 * PARENT role. Every route starts with linkedChild(): a child who is not linked to the signed-in
 * parent gets 404 (not 403), so the response never shows whether that student exists.
 *
 * Visibility rules (CLAUDE.md section 5), enforced here and not in the app:
 *  - homework: hidden once reviewed for a month (the cleanup job sets hiddenAt); a reviewed item
 *    shows the date it leaves the list.
 *  - class updates: back three months at most; an update for one other student is not shown.
 *  - question papers: only when active.
 *  - marks: only when the office has made the results visible.
 *  - assignments: only when not deleted (a deleted assignment's link stops working).
 *  - files: a parent can open a file only if it belongs to something visible to one of their children.
 */

/** Homework is listed for this many days after it was given. */
export const HOMEWORK_WINDOW_DAYS = 60;
/** Class updates go back this many months (CLAUDE.md 5.5). */
const CLASS_UPDATE_MONTHS = 3;
/** The parent may nudge a teacher once a course has had no update for more than this many days. */
const REMIND_AFTER_DAYS = 2;
const DAY_MS = 86_400_000;

export const childSelect = { id: true, code: true, name: true, grade: true, status: true, sessionType: true, learningMode: true } as const;
export type Child = Prisma.StudentGetPayload<{ select: typeof childSelect }>;

/** One child and the courses they are enrolled in now: the scope every class-level rule uses. */
type Scope = { studentId: string; grade: Grade; courseIds: string[] };

const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  PENDING: "Waiting for office check",
  VERIFIED: "Verified",
  REJECTED: "Rejected",
};

export const childReadRouter = Router();

/** The child, if the given parent is linked to them. Anything else is a 404. */
export async function linkedChildOf(userId: string, studentId: unknown): Promise<Child> {
  const parsed = zId.safeParse(studentId);
  if (!parsed.success) throw notFound("This child");
  const link = await db().studentParent.findUnique({
    where: { userId_studentId: { userId, studentId: parsed.data } },
    select: { student: { select: childSelect } },
  });
  if (!link) throw notFound("This child");
  return link.student;
}

/** The child in the route, for the signed-in parent. */
export async function linkedChild(req: Request): Promise<Child> {
  return linkedChildOf(actor(req).id, req.params.studentId);
}

export async function enrolledCourses(studentId: string) {
  return db().enrolment.findMany({
    where: { studentId, endedAt: null },
    orderBy: { startedAt: "asc" },
    select: { id: true, courseId: true, startedAt: true, feeOverride: true, units: true, course: { select: { id: true, name: true, monthlyFee: true, category: true, isMandatory: true } } },
  });
}

async function scopeOf(child: Pick<Child, "id" | "grade">): Promise<Scope> {
  const enrol = await enrolledCourses(child.id);
  return { studentId: child.id, grade: child.grade, courseIds: enrol.map((e) => e.courseId) };
}

/** Every linked child with their current courses, for checks that span all of a parent's children. */
async function parentScopes(userId: string): Promise<Scope[]> {
  const links = await db().studentParent.findMany({
    where: { userId },
    select: { student: { select: { id: true, grade: true, enrolments: { where: { endedAt: null }, select: { courseId: true } } } } },
  });
  return links.map(({ student }) => ({ studentId: student.id, grade: student.grade, courseIds: student.enrolments.map((e) => e.courseId) }));
}

/** Items for one child: class-wide, or addressed to this child only. */
const audienceWhere = (s: Scope) => ({ OR: [{ studentId: null }, { studentId: s.studentId }] });

const assignmentWhere = (s: Scope): Prisma.AssignmentWhereInput => ({
  deletedAt: null,
  grade: s.grade,
  courseId: { in: s.courseIds },
  ...audienceWhere(s),
});

const paperWhere = (s: Scope): Prisma.QuestionPaperWhereInput => ({
  status: "ACTIVE",
  grade: s.grade,
  courseId: { in: s.courseIds },
  ...audienceWhere(s),
});

/** Whole days from one "YYYY-MM-DD" to another (negative if `to` is earlier). */
const daysBetweenDates = (from: string, to: string) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS;

/** "Remind teacher" is open once a course has had no update for more than two days (CLAUDE.md 5.5). */
export const remindOpen = (since: string, today: string) => daysBetweenDates(since, today) > REMIND_AFTER_DAYS;


// ───────────────────────────── Homework ─────────────────────────────

type HomeworkState = "todo" | "submitted" | "reviewed";

async function homeworkFor(child: Child, courseIds: string[]) {
  const rows = await db().homework.findMany({
    where: { grade: child.grade, courseId: { in: courseIds }, givenOn: { gte: dbDate(addDays(todayIst(), -HOMEWORK_WINDOW_DAYS)) } },
    orderBy: [{ givenOn: "desc" }, { createdAt: "desc" }],
    include: { course: { select: { name: true } }, createdBy: { select: { name: true } }, submissions: { where: { studentId: child.id }, take: 1 } },
  });
  const photoIds = rows.flatMap((h) => (h.submissions[0]?.imageFileId ? [h.submissions[0].imageFileId] : []));
  const photos = new Map((await db().storedFile.findMany({ where: { id: { in: photoIds } }, select: { id: true, originalName: true } })).map((f) => [f.id, f.originalName]));
  return rows.flatMap((h) => {
    const s = h.submissions[0];
    // Hidden by the cleanup job a month after review: gone from the list.
    if (s?.hiddenAt) return [];
    const status: HomeworkState = !s ? "todo" : s.status === "SUBMITTED" ? "submitted" : "reviewed";
    return [
      {
        homeworkId: h.id,
        submissionId: s?.id ?? null,
        title: h.title,
        details: h.details,
        subject: h.subject,
        courseName: h.course.name,
        teacherName: h.createdBy?.name ?? "",
        givenOn: ymd(h.givenOn),
        dueOn: ymd(h.dueOn),
        status,
        answer: s ? { text: s.text, photoFileId: s.imageFileId, photoName: s.imageFileId ? (photos.get(s.imageFileId) ?? null) : null, submittedOn: istDate(s.submittedAt), submittedType: s.imageFileId ? "Photo" : "Typed" } : null,
        feedback: s?.feedback ?? null,
        redo: s?.status === "REDO",
        checkedOn: s?.checkedAt ? istDate(s.checkedAt) : null,
        // Reviewed homework leaves the list one month after it was submitted (CLAUDE.md 5.4).
        removeOn: s && status === "reviewed" ? addMonths(istDate(s.submittedAt), 1) : null,
      },
    ];
  });
}

childReadRouter.get("/children/:studentId/homework", async (req, res) => {
  const child = await linkedChild(req);
  const { state } = parseQuery(z.object({ state: z.enum(["all", "todo", "submitted", "reviewed"]).default("all") }), req.query);
  const courses = (await enrolledCourses(child.id)).map((e) => e.courseId);
  const items = (await homeworkFor(child, courses)).filter((h) => state === "all" || h.status === state);
  res.json({ homework: items });
});

// ───────────────────────────── Class updates ─────────────────────────────

childReadRouter.get("/children/:studentId/class-updates", async (req, res) => {
  const child = await linkedChild(req);
  const q = parseQuery(z.object({ from: zDate.optional(), to: zDate.optional() }), req.query);
  const today = todayIst();
  const earliest = addMonths(today, -CLASS_UPDATE_MONTHS);
  const from = q.from ?? earliest;
  const to = q.to ?? today;
  if (from < earliest) throw badRequest("Class updates go back 3 months.", { from: `Pick ${earliest} or later.` });
  if (from > to) throw badRequest("The end date is before the start date.", { to: "Pick a date on or after the start date." });

  const scope = await scopeOf(child);
  const [updates, last, enrol] = await Promise.all([
    db().classUpdate.findMany({
      where: { grade: scope.grade, courseId: { in: scope.courseIds }, date: { gte: dbDate(from), lte: dbDate(to) }, ...audienceWhere(scope) },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 200,
      include: { course: { select: { name: true } } },
    }),
    db().classUpdate.groupBy({ by: ["courseId"], where: { grade: scope.grade, courseId: { in: scope.courseIds } }, _max: { date: true } }),
    enrolledCourses(child.id),
  ]);

  // "Remind teacher" shows when a course has had no update for more than two days. Before any
  // update, the clock starts when the child joined the course.
  const lastByCourse = new Map(last.map((g) => [g.courseId, g._max.date ? ymd(g._max.date) : null]));
  const courses = enrol.map((e) => {
    const lastUpdateOn = lastByCourse.get(e.courseId) ?? null;
    const since = lastUpdateOn ?? istDate(e.startedAt);
    return { courseId: e.courseId, courseName: e.course.name, lastUpdateOn, canRemind: remindOpen(since, today) };
  });

  res.json({
    from,
    to,
    updates: updates.map((u) => ({
      id: u.id,
      date: ymd(u.date),
      courseId: u.courseId,
      courseName: u.course.name,
      subject: u.subject,
      text: u.text,
      homework: u.homework,
      homeworkStatus: u.homeworkStatus,
      authorName: u.authorName,
      forThisStudent: u.studentId !== null,
      postedAt: u.createdAt.toISOString(),
    })),
    courses,
  });
});

// ───────────────────────────── Timetable and today ─────────────────────────────

async function timetableFor(child: Child, courseIds: string[]) {
  const rows = await db().teachingAssignment.findMany({
    where: { grade: child.grade, courseId: { in: courseIds } },
    include: { course: { select: { name: true } }, staff: { select: { name: true } }, slots: { orderBy: [{ day: "asc" }, { startTime: "asc" }] } },
  });
  return rows
    .flatMap((ta) =>
      ta.slots.map((s) => ({
        day: s.day,
        startTime: s.startTime,
        endTime: s.endTime,
        room: s.room,
        subject: ta.subject || ta.course.name,
        courseName: ta.course.name,
        teacherName: ta.staff.name,
      })),
    )
    .sort((a, b) => a.day - b.day || a.startTime.localeCompare(b.startTime));
}

childReadRouter.get("/children/:studentId/timetable", async (req, res) => {
  const child = await linkedChild(req);
  const courses = (await enrolledCourses(child.id)).map((e) => e.courseId);
  res.json({ slots: await timetableFor(child, courses) });
});

/** Today at a glance for the home screen: attendance, the plan, homework, fees and unread notices. */
childReadRouter.get("/children/:studentId/home", async (req, res) => {
  const child = await linkedChild(req);
  const today = todayIst();
  const enrol = await enrolledCourses(child.id);
  const courses = enrol.map((e) => e.courseId);
  if (enrol.length) await ensureRecord(child.id, monthKey());

  const [attendance, plan, homework, records, unread] = await Promise.all([
    db().attendanceRecord.findMany({ where: { studentId: child.id, date: dbDate(today) }, orderBy: { classStart: "asc" } }),
    timetableFor(child, courses),
    homeworkFor(child, courses),
    db().feeRecord.findMany({ where: { studentId: child.id }, select: { month: true, totalDue: true, paid: true, status: true } }),
    db().notification.count({ where: { recipientType: "PARENT", studentId: child.id, readAt: null } }),
  ]);
  const thisMonth = records.find((r) => r.month === monthKey());

  res.json({
    child: { id: child.id, name: child.name, grade: child.grade, status: child.status },
    today: {
      date: today,
      attendance: attendance.map((a) => ({ classKey: a.classKey || null, classStart: a.classStart || null, status: a.status, checkedInAt: a.rfidAt?.toISOString() ?? null })),
      plan: plan.filter((s) => s.day === istWeekday()),
    },
    homework: {
      todo: homework.filter((h) => h.status === "todo").length,
      feedback: homework.filter((h) => h.status === "reviewed").length,
    },
    fees: {
      outstanding: records.reduce((t, r) => t + balanceOf(r), 0),
      thisMonth: thisMonth ? { status: thisMonth.status, balance: balanceOf(thisMonth) } : null,
    },
    unreadNotifications: unread,
  });
});

// ───────────────────────────── Attendance and leave ─────────────────────────────

childReadRouter.get("/children/:studentId/attendance", async (req, res) => {
  const child = await linkedChild(req);
  const { month } = parseQuery(z.object({ month: zMonth.default(() => monthKey()) }), req.query);
  const { from, to } = monthBounds(month);
  const records = await db().attendanceRecord.findMany({
    where: { studentId: child.id, date: { gte: dbDate(from), lte: dbDate(to) } },
    orderBy: [{ date: "asc" }, { classStart: "asc" }],
  });
  const courses = (await enrolledCourses(child.id)).map((e) => e.courseId);
  const names = await courseNames(records.map((r) => r.classKey));

  // Totals: each class mark counts. A whole-day mark (gate tap or leave) counts only on a day with no class marks.
  const byDay = new Map<string, typeof records>();
  for (const r of records) byDay.set(ymd(r.date), [...(byDay.get(ymd(r.date)) ?? []), r]);
  const totals = { present: 0, absent: 0, leave: 0 };
  for (const rs of byDay.values()) {
    const classRows = rs.filter((r) => r.classKey !== "");
    for (const r of classRows.length ? classRows : rs) {
      if (r.status === "PRESENT") totals.present++;
      else if (r.status === "ABSENT") totals.absent++;
      else if (r.status === "LEAVE") totals.leave++;
    }
  }

  // Classes running today with no mark yet ("Pending" in the app), for the current month only.
  const today = todayIst();
  const pendingToday: { label: string; startTime: string }[] = [];
  if (month === monthKey() && courses.length) {
    const weekday = istWeekday();
    const todayRows = records.filter((r) => ymd(r.date) === today);
    const classes = await db().teachingAssignment.findMany({
      where: { grade: child.grade, courseId: { in: courses }, slots: { some: { day: weekday } } },
      include: { course: { select: { name: true } }, slots: { where: { day: weekday }, orderBy: { startTime: "asc" }, select: { startTime: true } } },
    });
    for (const ta of classes) {
      const key = classKey({ grade: child.grade, courseId: ta.courseId, subject: ta.subject });
      for (const slot of ta.slots) {
        if (!todayRows.some((r) => r.classKey === key && r.classStart === slot.startTime))
          pendingToday.push({ label: ta.subject || ta.course.name, startTime: slot.startTime });
      }
    }
  }

  res.json({
    month,
    monthLabel: monthLabel(month),
    totals,
    pendingToday,
    records: records.map((r) => ({
      date: ymd(r.date),
      classKey: r.classKey || null,
      label: r.classKey ? parseClassKey(r.classKey)?.subject || names.get(parseClassKey(r.classKey)?.courseId ?? "") || "Class" : "Whole day",
      classStart: r.classStart || null,
      status: r.status,
      statusLabel: attendanceStatusLabel[r.status],
      source: r.source,
      checkedInAt: r.rfidAt?.toISOString() ?? null,
      late: r.late,
    })),
  });
});

childReadRouter.get("/children/:studentId/leave", async (req, res) => {
  const child = await linkedChild(req);
  const rows = await db().leaveRequest.findMany({ where: { kind: "STUDENT", studentId: child.id }, orderBy: { requestedAt: "desc" }, take: 100 });
  res.json({
    leave: rows.map((r) => ({
      id: r.id,
      studentName: child.name,
      grade: child.grade,
      fromDate: ymd(r.fromDate),
      toDate: ymd(r.toDate),
      sessions: r.sessions,
      reason: r.reason,
      status: r.status,
      decisionNote: r.decisionNote,
      requestedAt: r.requestedAt.toISOString(),
      reviewedAt: r.reviewedAt?.toISOString() ?? null,
    })),
  });
});

// ───────────────────────────── Fees and payments ─────────────────────────────

childReadRouter.get("/children/:studentId/fees", async (req, res) => {
  const child = await linkedChild(req);
  const { month } = parseQuery(z.object({ month: zMonth.default(() => monthKey()) }), req.query);
  const enrol = await enrolledCourses(child.id);
  if (month <= monthKey() && enrol.length) await ensureRecord(child.id, month);

  const [records, selected] = await Promise.all([
    db().feeRecord.findMany({ where: { studentId: child.id }, orderBy: { month: "desc" }, select: { month: true, totalDue: true, paid: true, status: true } }),
    db().feeRecord.findUnique({
      where: { studentId_month: { studentId: child.id, month } },
      include: { charges: { orderBy: { createdAt: "asc" } }, events: { orderBy: { at: "desc" }, take: 100 } },
    }),
  ]);
  const outstanding = records.reduce((t, r) => t + balanceOf(r), 0);

  res.json({
    outstanding,
    outstandingLabel: formatINR(outstanding),
    month,
    monthLabel: monthLabel(month),
    months: records.map((r) => ({
      month: r.month,
      monthLabel: monthLabel(r.month),
      status: r.status,
      statusLabel: feeStatusLabel[r.status],
      totalDue: r.totalDue,
      paid: r.paid,
      balance: balanceOf(r),
    })),
    record: selected
      ? {
          totalDue: selected.totalDue,
          paid: selected.paid,
          balance: balanceOf(selected),
          status: selected.status,
          statusLabel: feeStatusLabel[selected.status],
          charges: selected.charges.map((c) => ({ type: c.type, label: c.label, detail: c.detail, amount: c.amount })),
          history: selected.events.map((e) => ({ id: e.id, at: e.at.toISOString(), text: e.text, amount: e.amount, kind: e.kind })),
        }
      : null,
  });
});

const paymentRow = (p: {
  id: string;
  studentId: string;
  amount: number;
  method: keyof typeof paymentMethodLabel;
  reference: string | null;
  paidOn: Date;
  status: PaymentStatus;
  source: string;
  submittedAt: Date;
  note: string | null;
  record: { month: string } | null;
}) => ({
  id: p.id,
  studentId: p.studentId,
  amount: p.amount,
  method: p.method,
  methodLabel: paymentMethodLabel[p.method],
  reference: p.reference,
  paidOn: ymd(p.paidOn),
  status: p.status,
  statusLabel: PAYMENT_STATUS_LABEL[p.status],
  source: p.source,
  submittedAt: p.submittedAt.toISOString(),
  note: p.note,
  month: p.record?.month ?? null,
});

childReadRouter.get("/children/:studentId/payments", async (req, res) => {
  const child = await linkedChild(req);
  const rows = await db().payment.findMany({
    where: { studentId: child.id },
    orderBy: { submittedAt: "desc" },
    take: 100,
    include: { record: { select: { month: true } } },
  });
  res.json({ payments: rows.map(paymentRow) });
});

async function paymentDetail(paymentId: string, studentIds: string[]) {
  const p = await db().payment.findFirst({
    where: { id: paymentId, studentId: { in: studentIds } },
    include: { record: { select: { id: true, month: true, totalDue: true, paid: true } } },
  });
  if (!p) return null;
  const history = p.recordId ? await db().feeEvent.findMany({ where: { recordId: p.recordId }, orderBy: { at: "desc" }, take: 100 }) : [];
  return {
    payment: { ...paymentRow(p), reviewedAt: p.reviewedAt?.toISOString() ?? null, recordedByOffice: p.source === "ADMIN" },
    // Balance of the fee month this payment belongs to, after it (only VERIFIED payments reduce it).
    balanceAfter: p.record ? balanceOf(p.record) : null,
    history: history.map((e) => ({ id: e.id, at: e.at.toISOString(), text: e.text, amount: e.amount, kind: e.kind })),
  };
}

childReadRouter.get("/children/:studentId/payments/:paymentId", async (req, res) => {
  const child = await linkedChild(req);
  const paymentId = zId.safeParse(req.params.paymentId);
  if (!paymentId.success) throw notFound("This payment");
  const detail = await paymentDetail(paymentId.data, [child.id]);
  if (!detail) throw notFound("This payment");
  res.json(detail);
});

/** A payment by id, for any child linked to the parent (the payment screen has only the payment id). */
childReadRouter.get("/payments/:paymentId", async (req, res) => {
  const paymentId = zId.safeParse(req.params.paymentId);
  if (!paymentId.success) throw notFound("This payment");
  const links = await db().studentParent.findMany({ where: { userId: actor(req).id }, select: { studentId: true } });
  const detail = await paymentDetail(paymentId.data, links.map((l) => l.studentId));
  if (!detail) throw notFound("This payment");
  res.json(detail);
});

// ───────────────────────────── Marks, papers, assignments ─────────────────────────────

childReadRouter.get("/children/:studentId/marks", async (req, res) => {
  const child = await linkedChild(req);
  const scope = await scopeOf(child);
  const tests = await db().test.findMany({
    where: { grade: scope.grade, courseId: { in: scope.courseIds }, resultsVisible: true },
    orderBy: [{ heldOn: "desc" }, { createdAt: "desc" }],
    include: { course: { select: { name: true } }, marks: { where: { studentId: child.id }, take: 1 } },
  });
  const rows = tests.map((t) => ({
    testId: t.id,
    name: t.name,
    subject: t.subject,
    courseName: t.course.name,
    maxMarks: t.maxMarks,
    heldOn: t.heldOn ? ymd(t.heldOn) : null,
    score: t.marks[0]?.score ?? null,
  }));
  // The average is over the tests that have a mark: sum of marks / sum of their maximums.
  const scored = rows.filter((r) => r.score !== null);
  const scoredTotal = scored.reduce((t, r) => t + (r.score ?? 0), 0);
  const maxTotal = scored.reduce((t, r) => t + r.maxMarks, 0);
  res.json({ tests: rows, average: { scored: scoredTotal, max: maxTotal, percent: pct(scoredTotal, maxTotal) } });
});

childReadRouter.get("/children/:studentId/papers", async (req, res) => {
  const child = await linkedChild(req);
  const scope = await scopeOf(child);
  const rows = await db().questionPaper.findMany({
    where: paperWhere(scope),
    orderBy: { activatedAt: "desc" },
    select: { id: true, title: true, subject: true, activatedAt: true, fileId: true },
  });
  const files = await db().storedFile.findMany({ where: { id: { in: rows.map((r) => r.fileId) } }, select: { id: true, originalName: true } });
  const names = new Map(files.map((f) => [f.id, f.originalName]));
  res.json({
    papers: rows.map((p) => ({ id: p.id, title: p.title, subject: p.subject, activatedAt: p.activatedAt?.toISOString() ?? null, fileId: p.fileId, fileName: names.get(p.fileId) ?? null })),
  });
});

childReadRouter.get("/children/:studentId/assignments", async (req, res) => {
  const child = await linkedChild(req);
  const scope = await scopeOf(child);
  const rows = await db().assignment.findMany({
    where: assignmentWhere(scope),
    orderBy: [{ dueOn: "asc" }, { createdAt: "desc" }],
    include: { course: { select: { name: true } }, createdBy: { select: { name: true, email: true } } },
  });
  const files = await db().storedFile.findMany({ where: { id: { in: rows.map((r) => r.fileId) } }, select: { id: true, originalName: true } });
  const names = new Map(files.map((f) => [f.id, f.originalName]));
  res.json({
    assignments: rows.map((a) => ({
      id: a.id,
      title: a.title,
      subject: a.subject,
      courseName: a.course.name,
      instructions: a.instructions,
      dueOn: a.dueOn ? ymd(a.dueOn) : null,
      createdAt: a.createdAt.toISOString(),
      fileId: a.fileId,
      fileName: names.get(a.fileId) ?? null,
      teacherName: a.createdBy?.name ?? "",
      // Answers go to the teacher by email; they are not uploaded in the app.
      teacherEmail: a.createdBy?.email ?? null,
    })),
  });
});

// ───────────────────────────── Enrolments, competitions ─────────────────────────────

childReadRouter.get("/children/:studentId/enrolments", async (req, res) => {
  const child = await linkedChild(req);
  const [enrol, changes, regs] = await Promise.all([
    enrolledCourses(child.id),
    db().enrolmentChange.findMany({ where: { studentId: child.id }, orderBy: { requestedAt: "desc" }, take: 50 }),
    db().competitionRegistration.findMany({
      where: { studentId: child.id },
      orderBy: { createdAt: "desc" },
      include: { competition: { select: { name: true, date: true } } },
    }),
  ]);
  const courseIds = [...new Set(changes.flatMap((c) => [...c.addCourseIds, ...c.removeCourseIds]))];
  const courseNames = new Map(
    (await db().course.findMany({ where: { id: { in: courseIds } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]),
  );
  const subIds = [...new Set(regs.flatMap((r) => r.subCompetitionIds))];
  const subNames = new Map(
    (await db().subCompetition.findMany({ where: { id: { in: subIds } }, select: { id: true, name: true } })).map((s) => [s.id, s.name]),
  );

  res.json({
    enrolments: enrol.map((e) => ({
      id: e.id,
      courseId: e.courseId,
      courseName: e.course.name,
      category: e.course.category,
      mandatory: e.course.isMandatory,
      monthlyFee: e.feeOverride ?? e.course.monthlyFee,
      feeOverride: e.feeOverride,
      units: e.units,
      startedOn: istDate(e.startedAt),
      canDrop: true,
    })),
    changes: changes.map((c) => ({
      id: c.id,
      code: c.code,
      status: c.status,
      addCourses: c.addCourseIds.map((id) => courseNames.get(id) ?? "Course"),
      removeCourses: c.removeCourseIds.map((id) => courseNames.get(id) ?? "Course"),
      note: c.note,
      requestedAt: c.requestedAt.toISOString(),
    })),
    competitions: regs.map((r) => ({
      id: r.id,
      name: r.competition.name,
      date: ymd(r.competition.date),
      total: r.total,
      transport: r.transport,
      status: r.status.toLowerCase(),
      decisionNote: r.decisionNote,
      requestedAt: r.createdAt.toISOString(),
      subCompetitions: r.subCompetitionIds.map((id) => subNames.get(id) ?? "Event"),
    })),
  });
});

/**
 * Competitions the child can sign up for: published, not archived, upcoming, and open to the child's grade.
 * The office approves each sign-up (`POST /children/:id/competitions`).
 */
childReadRouter.get("/children/:studentId/competition-options", async (req, res) => {
  const child = await linkedChild(req);
  const today = todayIst();
  const rows = await db().competition.findMany({
    where: { published: true, archivedAt: null, grades: { has: child.grade }, date: { gte: dbDate(today) } },
    orderBy: { date: "asc" },
    include: { subCompetitions: { orderBy: { sortOrder: "asc" } } },
  });
  res.json({
    rows: rows.map((c) => ({
      id: c.id,
      name: c.name,
      date: ymd(c.date),
      registrationFee: c.registrationFee,
      transportFee: c.transportFee,
      description: c.description,
      subCompetitions: c.subCompetitions.map((s) => ({ id: s.id, name: s.name, fee: s.fee })),
    })),
  });
});

// ───────────────────────────── Files ─────────────────────────────

/**
 * Whether a file belongs to something a linked child can see: their own homework photo, an
 * active paper, a live assignment, or a payment screenshot they sent.
 */
async function parentCanOpenFile(userId: string, fileId: string): Promise<boolean> {
  const scopes = await parentScopes(userId);
  if (!scopes.length) return false;
  const childIds = scopes.map((s) => s.studentId);
  const hits = await Promise.all([
    db().homeworkSubmission.count({ where: { imageFileId: fileId, hiddenAt: null, studentId: { in: childIds } } }),
    db().assignment.count({ where: { fileId, OR: scopes.map(assignmentWhere) } }),
    db().questionPaper.count({ where: { fileId, OR: scopes.map(paperWhere) } }),
    db().payment.count({ where: { screenshotFileId: fileId, studentId: { in: childIds } } }),
  ]);
  return hits.some((n) => n > 0);
}

/** A signed, expiring link for a file the parent may see. The app downloads it from the public path. */
childReadRouter.get("/files/:fileId/link", async (req, res) => {
  const parsed = zId.safeParse(req.params.fileId);
  if (!parsed.success) throw notFound("File");
  const fileId = parsed.data;
  if (!(await parentCanOpenFile(actor(req).id, fileId))) throw notFound("File");
  const file = await db().storedFile.findUnique({ where: { id: fileId } });
  if (!file || file.deletedAt) throw notFound("File");
  const token = signFileToken(file.id);
  res.json({ token, path: `/v1/public/files/${token}` });
});

