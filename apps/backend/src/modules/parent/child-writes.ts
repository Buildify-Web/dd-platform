import { formatINR, gradeLabel, istDate, monthKey, rupeesSchema } from "@dd/shared/domain";
import { Router } from "express";
import * as z from "zod";
import { addDays, dbDate, todayIst, ymd } from "../../lib/dates";
import { db } from "../../lib/db";
import { badRequest, conflict, HttpError, notFound, unauthenticated } from "../../lib/errors";
import { actor } from "../../middleware/auth";
import { idParam, parseBody, zDate, zId, zMonth } from "../../middleware/validate";
import { audit } from "../../services/audit";
import { balanceOf, ensureRecord } from "../../services/fees";
import { notifyAdmins, notifyUsers } from "../../services/notify";
import { createEnrolmentChange } from "../approvals/routes";
import { assertSessionFits } from "../common";
import { enrolledCourses, HOMEWORK_WINDOW_DAYS, linkedChild, linkedChildOf, remindOpen } from "./child-reads";

/**
 * Parent write routes (Phase 5): homework answers, leave requests, course changes, payment reports,
 * "remind teacher" and enquiries. Mounted under /v1/parent, so only PARENT accounts reach them, and
 * every per-child route checks the child is linked to the signed-in parent (404 otherwise).
 *
 * The office still decides: leave and course changes are created PENDING and payments are PENDING
 * until verified. Only verified payments reduce a balance (CLAUDE.md 5.8).
 */

export const PARENT_TEXT_MAX = 1000;
export const LEAVE_REASON_MAX = 300;
export const ENQUIRY_MAX = 500;
export const PARENT_PHOTO_MAX_BYTES = 2 * 1024 * 1024;
export const REMIND_TITLE = "Parent asks for a class update";
/** Course changes per request, to keep a request readable for the office. */
const MAX_COURSES_PER_REQUEST = 10;

// ───────────────────────────── Pure rules (no database) ─────────────────────────────

/** A leave starts today or later and ends on or after its start. Null when fine. */
export function leaveDatesProblem(from: string, to: string, today: string): Record<string, string> | null {
  if (from < today) return { from: "Pick today or a later day." };
  if (to < from) return { to: "The end date is before the start date." };
  return null;
}

/**
 * The most a parent can report for a month: the balance still due, less what other reports are still
 * waiting for the office. Returns the message to show, or null when the amount fits.
 */
export function paymentAmountProblem(amount: number, balance: number, pendingReported: number): string | null {
  const room = balance - pendingReported;
  if (room <= 0) return "Nothing is left to report for this month.";
  if (amount > room) return `The most you can report for this month is ${formatINR(room)}.`;
  return null;
}

/** A homework answer is editable until the teacher checks it. "Needs redo" reopens it. */
export function homeworkLocked(status: "SUBMITTED" | "CHECKED" | "REDO" | undefined): boolean {
  return status === "CHECKED";
}

/** An answer is either typed or a photo, never both and never neither. */
export function answerProblem(text: string | undefined, photoFileId: string | undefined): Record<string, string> | null {
  const typed = (text ?? "").trim().length > 0;
  const photo = photoFileId !== undefined;
  if (typed === photo) return { text: "Type an answer or add a photo, not both." };
  return null;
}

// ───────────────────────────── Bodies ─────────────────────────────

const homeworkBody = z
  .object({
    text: z.string().max(PARENT_TEXT_MAX, { error: `Max ${PARENT_TEXT_MAX} characters.` }).optional(),
    photoFileId: zId.optional(),
  })
  .strict();

const leaveBody = z
  .object({
    mode: z.enum(["sessions", "range"]),
    from: zDate,
    to: zDate.optional(),
    sessions: z.array(z.enum(["DAY", "MORNING", "EVENING"])).max(2).default([]),
    reason: z
      .string()
      .trim()
      .min(1, { error: "Add a reason." })
      .max(LEAVE_REASON_MAX, { error: `Max ${LEAVE_REASON_MAX} characters.` }),
  })
  .strict();

const courseBody = z
  .object({
    add: z.array(zId).max(MAX_COURSES_PER_REQUEST).default([]),
    drop: z.array(zId).max(MAX_COURSES_PER_REQUEST).default([]),
  })
  .strict();

const paymentBody = z
  .object({
    month: zMonth,
    amount: rupeesSchema.refine((n) => n > 0, { error: "Enter the amount received." }),
    method: z.enum(["GPAY", "BANK_TRANSFER"]),
    reference: z
      .string()
      .trim()
      .min(1, { error: "Add the UTR or GPay ID." })
      .max(60, { error: "Max 60 characters." }),
    paidOn: zDate,
    screenshotFileId: zId.optional(),
  })
  .strict();

const enquiryBody = z
  .object({
    text: z
      .string()
      .trim()
      .min(1, { error: "Write your question." })
      .max(ENQUIRY_MAX, { error: `Max ${ENQUIRY_MAX} characters.` }),
    studentId: zId.optional(),
  })
  .strict();

// ───────────────────────────── Helpers ─────────────────────────────

/** A file the parent uploaded for this purpose: an image of 2 MB or less, still live. */
async function ownPhoto(fileId: string, userId: string, purpose: "HOMEWORK" | "PAYMENT_PROOF", field: string) {
  const f = await db().storedFile.findUnique({ where: { id: fileId } });
  if (!f || f.deletedAt || f.uploadedById !== userId || f.purpose !== purpose) {
    throw badRequest("Upload the photo first, then send it.", { [field]: "Choose a photo you uploaded." });
  }
  if (!f.mimeType.startsWith("image/") || f.size > PARENT_PHOTO_MAX_BYTES) {
    throw badRequest("Use a JPG or PNG up to 2 MB.", { [field]: "Use a JPG or PNG up to 2 MB." });
  }
  return f;
}

/** Start of an IST calendar day as an instant. */
const startOfIstDay = (day: string) => new Date(`${day}T00:00:00+05:30`);

// ───────────────────────────── Routes ─────────────────────────────

export const childWriteRouter = Router();

/**
 * Homework answer: create, or update while the teacher has not checked it. A reviewed answer is
 * locked (HOMEWORK_REVIEWED). The teacher is notified on each submit or update.
 */
childWriteRouter.post("/children/:studentId/homework/:homeworkId/submission", async (req, res) => {
  const a = actor(req);
  const child = await linkedChild(req);
  const homeworkId = idParam(req.params.homeworkId, "That homework");
  const body = parseBody(homeworkBody, req.body);
  const problem = answerProblem(body.text, body.photoFileId);
  if (problem) throw badRequest("Type an answer or add a photo, not both.", problem);

  const today = todayIst();
  const courses = (await enrolledCourses(child.id)).map((e) => e.courseId);
  const hw = await db().homework.findUnique({ where: { id: homeworkId } });
  if (!hw || hw.grade !== child.grade || !courses.includes(hw.courseId) || ymd(hw.givenOn) < addDays(today, -HOMEWORK_WINDOW_DAYS)) {
    throw notFound("That homework");
  }
  const existing = await db().homeworkSubmission.findUnique({ where: { homeworkId_studentId: { homeworkId: hw.id, studentId: child.id } } });
  if (existing?.hiddenAt) throw notFound("That homework");
  if (homeworkLocked(existing?.status)) {
    throw new HttpError(409, "HOMEWORK_REVIEWED", "The teacher has checked this homework, so it can't be changed.");
  }
  if (body.photoFileId) await ownPhoto(body.photoFileId, a.id, "HOMEWORK", "photoFileId");

  const data = {
    text: body.photoFileId ? null : (body.text ?? "").trim(),
    imageFileId: body.photoFileId ?? null,
    status: "SUBMITTED" as const,
    submittedAt: new Date(),
    feedback: null,
    checkedById: null,
    checkedAt: null,
  };
  const sub = await db().homeworkSubmission.upsert({
    where: { homeworkId_studentId: { homeworkId: hw.id, studentId: child.id } },
    create: { homeworkId: hw.id, studentId: child.id, ...data },
    update: data,
  });
  if (hw.createdById) {
    await notifyUsers([hw.createdById], {
      category: "HOMEWORK",
      title: existing ? "Homework updated by parent" : "Homework submitted by parent",
      body: `${child.name}: ${hw.title}`,
    });
  }
  await audit(req, {
    area: "HOMEWORK",
    action: existing ? "homework.parent_update" : "homework.parent_submit",
    summary: `${existing ? "updated" : "submitted"} the homework "${hw.title}" for ${child.name}`,
    entityType: "HomeworkSubmission",
    entityId: sub.id,
  });
  res.status(existing ? 200 : 201).json({ id: sub.id, status: "submitted", updated: existing !== null });
});

/** Leave request for a child, PENDING until the office decides. */
childWriteRouter.post("/children/:studentId/leave", async (req, res) => {
  const a = actor(req);
  const child = await linkedChild(req);
  const body = parseBody(leaveBody, req.body);
  const to = body.mode === "sessions" ? body.from : body.to;
  if (!to) throw badRequest("Pick an end date.", { to: "Pick the last day of the leave." });
  const problem = leaveDatesProblem(body.from, to, todayIst());
  if (problem) throw badRequest("Check the leave dates.", problem);
  const sessions = [...new Set(body.sessions)];
  for (const s of sessions) assertSessionFits(child.grade, s);

  const clash = await db().leaveRequest.findFirst({
    where: {
      kind: "STUDENT",
      studentId: child.id,
      status: { in: ["PENDING", "APPROVED"] },
      fromDate: { lte: dbDate(to) },
      toDate: { gte: dbDate(body.from) },
    },
    select: { id: true },
  });
  if (clash) throw conflict("A leave request already covers these dates.");

  const leave = await db().leaveRequest.create({
    data: { kind: "STUDENT", studentId: child.id, fromDate: dbDate(body.from), toDate: dbDate(to), sessions, reason: body.reason, status: "PENDING" },
  });
  await notifyAdmins({
    category: "APPROVALS",
    title: "Leave request",
    body: `${child.name}: ${body.from}${to !== body.from ? ` to ${to}` : ""}. ${body.reason.slice(0, 120)}`,
    actionLabel: "Review",
    href: `/admin/approvals/leave/${leave.id}`,
  });
  await audit(req, { area: "APPROVALS", action: "leave.parent_request", summary: `${a.name} asked for leave for ${child.name}`, entityType: "LeaveRequest", entityId: leave.id });
  res.status(201).json({ id: leave.id, status: "pending" });
});

/**
 * Course change for a child: add or drop courses at any time. The
 * office approves the request before it takes effect.
 */
childWriteRouter.post("/children/:studentId/course-changes", async (req, res) => {
  const a = actor(req);
  const child = await linkedChild(req);
  const body = parseBody(courseBody, req.body);
  if (!body.add.length && !body.drop.length) throw badRequest("Pick a course to add or drop.", { add: "Pick at least one change." });
  if (body.add.some((id) => body.drop.includes(id))) throw badRequest("A course can't be added and dropped together.", { drop: "Remove it from one list." });

  const enrolled = await enrolledCourses(child.id);
  const enrolledIds = new Set(enrolled.map((e) => e.courseId));
  const pending = await db().enrolmentChange.findMany({ where: { studentId: child.id, status: "PENDING" }, select: { addCourseIds: true, removeCourseIds: true } });
  const pendingAdd = new Set(pending.flatMap((p) => p.addCourseIds));
  const pendingDrop = new Set(pending.flatMap((p) => p.removeCourseIds));

  if (body.add.length) {
    const courses = await db().course.findMany({ where: { id: { in: body.add } }, select: { id: true, name: true, grades: true, published: true, archivedAt: true } });
    for (const id of body.add) {
      const c = courses.find((x) => x.id === id);
      if (!c || !c.published || c.archivedAt) throw badRequest("That course is not open for enrolment.", { add: "Pick a course from the list." });
      if (!c.grades.includes(child.grade)) throw badRequest(`${c.name} is not offered for ${gradeLabel(child.grade)}.`, { add: "Pick a course for this grade." });
      if (enrolledIds.has(id)) throw badRequest(`${c.name} is already enrolled.`, { add: "Remove it from the list." });
      if (pendingAdd.has(id)) throw badRequest(`${c.name} is already waiting for approval.`, { add: "Remove it from the list." });
    }
  }

  if (body.drop.length) {
    for (const id of body.drop) {
      const e = enrolled.find((x) => x.courseId === id);
      if (!e) throw badRequest("You can only drop a course the child is enrolled in.", { drop: "Pick an enrolled course." });
      if (e.course.isMandatory) throw badRequest(`${e.course.name} is compulsory and can't be dropped.`, { drop: "Remove it from the list." });
      if (pendingDrop.has(id)) throw badRequest(`${e.course.name} is already waiting to be dropped.`, { drop: "Remove it from the list." });
    }
  }

  const change = await createEnrolmentChange(child.id, body.add, body.drop);
  await audit(req, { area: "APPROVALS", action: "enrolment.parent_request", summary: `${a.name} asked for a course change for ${child.name}`, entityType: "EnrolmentChange", entityId: change.id });
  res.status(201).json({ id: change.id, code: change.code, status: "pending" });
});

/**
 * Payment reported by the parent: PENDING until the office verifies it. The amount may not exceed the
 * balance still due for that month, less what other reports are waiting.
 */
childWriteRouter.post("/children/:studentId/payments", async (req, res) => {
  const a = actor(req);
  const child = await linkedChild(req);
  const body = parseBody(paymentBody, req.body);
  const today = todayIst();
  if (body.month > monthKey()) throw badRequest("Pick this month or an earlier one.", { month: "A future month can't be paid yet." });
  if (body.paidOn > today) throw badRequest("The payment date is in the future.", { paidOn: "Pick today or earlier." });

  const record = await ensureRecord(child.id, body.month);
  const waiting = await db().payment.aggregate({ where: { recordId: record.id, status: "PENDING" }, _sum: { amount: true } });
  const problem = paymentAmountProblem(body.amount, balanceOf(record), waiting._sum.amount ?? 0);
  if (problem) throw badRequest(problem, { amount: problem });
  const shot = body.screenshotFileId ? await ownPhoto(body.screenshotFileId, a.id, "PAYMENT_PROOF", "screenshotFileId") : null;

  const payment = await db().payment.create({
    data: {
      studentId: child.id,
      recordId: record.id,
      amount: body.amount,
      method: body.method,
      reference: body.reference,
      paidOn: dbDate(body.paidOn),
      source: "PARENT",
      status: "PENDING",
      submittedByName: a.name,
      screenshotFileId: shot?.id ?? null,
    },
  });
  await notifyAdmins({
    category: "PAYMENTS",
    title: "Payment reported by parent",
    body: `${child.name}: ${formatINR(body.amount)} for ${body.month}, ref ${body.reference}. Waiting for your check.`,
    actionLabel: "Review",
    href: "/admin/fees",
  });
  await audit(req, { area: "FEES", action: "payment.parent_report", summary: `${a.name} reported a payment of ${formatINR(body.amount)} for ${child.name}`, entityType: "Payment", entityId: payment.id });
  res.status(201).json({ id: payment.id, status: "pending" });
});

/**
 * "Remind teacher" on a class update: open when the course has had no update for more than two days.
 * Each parent may remind about a course once a day (the same reminder is not repeated).
 */
childWriteRouter.post("/children/:studentId/class-updates/:updateId/remind", async (req, res) => {
  const child = await linkedChild(req);
  const updateId = idParam(req.params.updateId, "That update");
  const enrolled = await enrolledCourses(child.id);
  const u = await db().classUpdate.findUnique({ where: { id: updateId }, include: { course: { select: { name: true } } } });
  const enrolment = u ? enrolled.find((e) => e.courseId === u.courseId) : undefined;
  if (!u || !enrolment || u.grade !== child.grade || (u.studentId !== null && u.studentId !== child.id)) throw notFound("That update");

  const last = await db().classUpdate.aggregate({ where: { grade: child.grade, courseId: u.courseId }, _max: { date: true } });
  const today = todayIst();
  const since = last._max.date ? ymd(last._max.date) : istDate(enrolment.startedAt);
  if (!remindOpen(since, today)) {
    throw badRequest("You can remind the teacher once a course has had no update for more than 2 days.", { updateId: "Not yet." });
  }

  const teachers = await db().teachingAssignment.findMany({ where: { grade: child.grade, courseId: u.courseId }, select: { staffId: true } });
  const staffIds = [...new Set(teachers.map((t) => t.staffId))];
  if (!staffIds.length) throw badRequest("No teacher is assigned to this class yet.", { updateId: "Ask the office to assign a teacher." });

  const text = `${child.name}'s parent asks for an update on ${u.course.name} (${gradeLabel(child.grade)}).`;
  const already = await db().notification.findFirst({
    where: { recipientType: "USER", studentId: child.id, title: REMIND_TITLE, body: text, createdAt: { gte: startOfIstDay(today) } },
    select: { id: true },
  });
  if (already) throw conflict("You have already asked the teacher about this today.");

  await db().notification.createMany({
    data: staffIds.map((userId) => ({ recipientType: "USER" as const, userId, studentId: child.id, category: "CLASSES" as const, title: REMIND_TITLE, body: text })),
  });
  await audit(req, { area: "HOMEWORK", action: "class_update.parent_remind", summary: `a parent asked for an update on ${u.course.name} for ${child.name}`, entityType: "ClassUpdate", entityId: u.id });
  res.json({ ok: true, notified: staffIds.length });
});

const competitionBody = z
  .object({
    competitionId: zId,
    subCompetitionIds: z.array(zId).max(20).default([]),
    transport: z.boolean().default(false),
  })
  .strict();

/**
 * Competition sign-up for a child. PENDING until the office approves it (the fee is added then). The total
 * is the selected event fees (or the registration fee when the competition has no events), plus the
 * transport fee when the parent asks for transport. A declined sign-up can be sent again.
 */
childWriteRouter.post("/children/:studentId/competitions", async (req, res) => {
  const a = actor(req);
  const child = await linkedChild(req);
  const body = parseBody(competitionBody, req.body);
  const c = await db().competition.findUnique({ where: { id: body.competitionId }, include: { subCompetitions: { select: { id: true, fee: true } } } });
  if (!c || !c.published || c.archivedAt || !c.grades.includes(child.grade) || ymd(c.date) < todayIst()) {
    throw notFound("That competition");
  }
  const eventIds = [...new Set(body.subCompetitionIds)];
  const events = new Map(c.subCompetitions.map((s) => [s.id, s.fee]));
  for (const id of eventIds) {
    if (!events.has(id)) throw badRequest("Pick an event from this competition.", { subCompetitionIds: "Pick an event from the list." });
  }
  if (c.subCompetitions.length > 0 && eventIds.length === 0) {
    throw badRequest("Pick at least one event.", { subCompetitionIds: "Pick at least one event." });
  }
  const eventsTotal = eventIds.reduce((t, id) => t + (events.get(id) ?? 0), 0);
  const base = c.subCompetitions.length > 0 ? eventsTotal : c.registrationFee;
  const transport = body.transport && c.transportFee > 0;
  const total = base + (transport ? c.transportFee : 0);

  const existing = await db().competitionRegistration.findUnique({
    where: { competitionId_studentId: { competitionId: c.id, studentId: child.id } },
    select: { id: true, status: true },
  });
  if (existing && existing.status !== "DECLINED") {
    throw conflict(existing.status === "APPROVED" ? "This child is already registered for this competition." : "This sign-up is already waiting for approval.");
  }
  const data = {
    subCompetitionIds: eventIds,
    transport,
    total,
    status: "PENDING" as const,
    decisionNote: null,
    reviewedAt: null,
    reviewedById: null,
  };
  const reg = await db().competitionRegistration.upsert({
    where: { competitionId_studentId: { competitionId: c.id, studentId: child.id } },
    create: { competitionId: c.id, studentId: child.id, ...data },
    update: data,
  });
  await notifyAdmins({
    category: "APPROVALS",
    title: "Competition sign-up",
    body: `${child.name} for ${c.name}: ${formatINR(total)}. Waiting for your approval.`,
    actionLabel: "Review",
    href: "/admin/approvals?tab=competitions",
  });
  await audit(req, {
    area: "APPROVALS",
    action: "competition.parent_signup",
    summary: `${a.name} signed ${child.name} up for ${c.name}`,
    entityType: "CompetitionRegistration",
    entityId: reg.id,
  });
  res.status(existing ? 200 : 201).json({ id: reg.id, status: "pending", total });
});

/** A question from a parent to the office. Lands in the website enquiries inbox. */
childWriteRouter.post("/enquiries", async (req, res) => {
  const a = actor(req);
  const body = parseBody(enquiryBody, req.body);
  const user = await db().user.findUnique({ where: { id: a.id }, select: { name: true, email: true, mobile: true } });
  if (!user) throw unauthenticated();
  const student = body.studentId ? await linkedChildOf(a.id, body.studentId) : null;
  const studentMobile = student ? (await db().student.findUnique({ where: { id: student.id }, select: { mobile: true } }))?.mobile : null;
  const mobile = studentMobile ?? user.mobile;
  if (!mobile) throw badRequest("We need a mobile number to reply.", { text: "Add the mobile number for your child's registration." });

  const enquiry = await db().enquiry.create({
    data: {
      name: user.name.slice(0, 100),
      mobile,
      email: user.email,
      grade: student ? gradeLabel(student.grade) : null,
      interests: [],
      message: body.text,
      source: "parent-app",
    },
  });
  await notifyAdmins({
    category: "SYSTEM",
    title: "New parent enquiry",
    body: `${enquiry.name}${student ? ` · ${gradeLabel(student.grade)}` : ""}: ${body.text.slice(0, 120)}`,
    actionLabel: "Open",
    href: "/admin/website?tab=enquiries",
  });
  res.status(201).json({ id: enquiry.id, ok: true });
});
