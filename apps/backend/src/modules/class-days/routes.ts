import { longTextSchema } from "@dd/shared/domain";
import { Router } from "express";
import * as z from "zod";
import { dbDate, todayIst, ymd } from "../../lib/dates";
import { db } from "../../lib/db";
import { badRequest, conflict, notFound } from "../../lib/errors";
import { actor, authenticate, requireRole } from "../../middleware/auth";
import { idParam, parseBody, zDate, zId } from "../../middleware/validate";
import { audit } from "../../services/audit";
import { notifyAdmins, notifyUsers } from "../../services/notify";
import { classLabel } from "../../services/scope";

/**
 * Class-day requests: a tutor asks to postpone, prepone or cancel one class on one date. Leave is a separate
 * request (LeaveRequest). Approved requests change attendance (see classDayStatus in services/scope.ts).
 */

/** 0 = Sunday … 6 = Saturday, for a calendar date (YYYY-MM-DD). */
const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const hhmm = z.string().regex(/^\d{2}:\d{2}$/, { error: "Use HH:MM." });
const KIND_WORD = { POSTPONE: "postpone", PREPONE: "prepone", CANCEL: "cancel" } as const;

const createBody = z
  .object({
    kind: z.enum(["POSTPONE", "PREPONE", "CANCEL"]),
    slotId: zId,
    date: zDate,
    newDate: zDate.optional(),
    newStart: hhmm.optional(),
    newEnd: hhmm.optional(),
    reason: longTextSchema.min(1, { error: "Add a reason." }),
  })
  .strict();

/** Whether the tutor already teaches at that time on that date (their own classes only). */
async function teachesThen(staffId: string, date: string, start: string, end: string, exceptSlotId?: string) {
  const n = await db().timetableSlot.count({
    where: {
      day: weekdayOf(date),
      startTime: { lt: end },
      endTime: { gt: start },
      teachingAssignment: { staffId },
      ...(exceptSlotId ? { id: { not: exceptSlotId } } : {}),
    },
  });
  return n > 0;
}

const slotInclude = { slot: { include: { teachingAssignment: { include: { course: { select: { name: true } } } } } } } as const;

export const classDayMineRouter = Router();
classDayMineRouter.use(authenticate, requireRole("STAFF"));

classDayMineRouter.get("/", async (req, res) => {
  const a = actor(req);
  const rows = await db().classDayRequest.findMany({ where: { staffId: a.id }, orderBy: { requestedAt: "desc" }, take: 50, include: slotInclude });
  res.json({
    items: rows.map((r) => {
      const ta = r.slot.teachingAssignment;
      return {
        id: r.id,
        kind: r.kind,
        status: r.status,
        label: classLabel(ta.grade, ta.course.name, ta.subject),
        date: ymd(r.date),
        newDate: r.newDate ? ymd(r.newDate) : null,
        newStart: r.newStart,
        newEnd: r.newEnd,
        reason: r.reason,
        decisionNote: r.decisionNote,
        requestedAt: r.requestedAt,
      };
    }),
  });
});

classDayMineRouter.post("/", async (req, res) => {
  const a = actor(req);
  const body = parseBody(createBody, req.body);
  const slot = await db().timetableSlot.findFirst({ where: { id: body.slotId, teachingAssignment: { staffId: a.id } }, include: slotInclude.slot.include });
  if (!slot) throw notFound("That class");
  if (weekdayOf(body.date) !== slot.day) throw badRequest("That class is not on this day of the week.", { date: "Pick a date that falls on the class's day." });
  const today = todayIst();
  if (body.date < today) throw badRequest("That date has already passed.", { date: "Pick today or a later date." });
  const ta = slot.teachingAssignment;
  const label = classLabel(ta.grade, ta.course.name, ta.subject);

  if (body.kind !== "CANCEL") {
    const { newDate, newStart, newEnd } = body;
    if (!newDate || !newStart || !newEnd) {
      throw badRequest("Add the new date and time.", { newDate: "Pick the new date.", newStart: "Pick a start time.", newEnd: "Pick an end time." });
    }
    if (newEnd <= newStart) throw badRequest("The class must end after it starts.", { newEnd: "Pick an end time after the start time." });
    if (newDate < today) throw badRequest("The new date has already passed.", { newDate: "Pick today or a later date." });
    // Earlier means the new start comes before the class's own start; later means after it.
    const earlier = `${newDate} ${newStart}` < `${body.date} ${slot.startTime}`;
    if (body.kind === "PREPONE" && !earlier) throw badRequest("A prepone moves the class earlier.", { newDate: "Pick a date or time before the class." });
    if (body.kind === "POSTPONE" && earlier) throw badRequest("A postpone moves the class later.", { newDate: "Pick a date or time after the class." });
    if (await teachesThen(a.id, newDate, newStart, newEnd, newDate === body.date ? slot.id : undefined)) {
      throw conflict("You already teach at that time on the new date.");
    }
  }

  const waiting = await db().classDayRequest.findFirst({ where: { slotId: slot.id, date: dbDate(body.date), status: "PENDING" }, select: { id: true } });
  if (waiting) throw conflict("You already have a request waiting for this class on that date.");

  const r = await db().classDayRequest.create({
    data: {
      kind: body.kind,
      staffId: a.id,
      slotId: slot.id,
      date: dbDate(body.date),
      newDate: body.kind === "CANCEL" || !body.newDate ? null : dbDate(body.newDate),
      newStart: body.kind === "CANCEL" ? null : (body.newStart ?? null),
      newEnd: body.kind === "CANCEL" ? null : (body.newEnd ?? null),
      reason: body.reason,
    },
  });
  await notifyAdmins({
    category: "APPROVALS",
    title: "Class request",
    body: `${a.name} asked to ${KIND_WORD[body.kind]} ${label} on ${body.date}.`,
    actionLabel: "Open",
    href: "/admin/approvals?tab=classes",
  });
  res.status(201).json({ id: r.id });
});

/** What is already decided for this class on this date (a tutor cover, or another approved change), or null. */
async function allocationFor(slotId: string, date: Date, exceptId: string): Promise<string | null> {
  const cover = await db().timetableCover.findFirst({ where: { slotId, date }, include: { substitute: { select: { name: true } } } });
  if (cover) return `Already allocated: ${cover.substitute.name} takes this class.`;
  const other = await db().classDayRequest.findFirst({
    where: { slotId, date, status: "APPROVED", id: { not: exceptId } },
    select: { kind: true, resolution: true, newDate: true, newStart: true, newEnd: true },
  });
  if (!other) return null;
  if (other.kind === "CANCEL") return other.resolution === "COVERED" ? "Already allocated: an alternative tutor takes this class." : "Already allocated: this class is a holiday that day.";
  return `Already allocated: this class is moved to ${other.newDate ? ymd(other.newDate) : "another date"}${other.newStart ? `, ${other.newStart}–${other.newEnd}` : ""}.`;
}

export const classDayAdminRouter = Router();
classDayAdminRouter.use(authenticate, requireRole("ADMIN"));

/** What the change means for the class, in words the tutor can act on. */
const outcome = (r: { kind: "POSTPONE" | "PREPONE" | "CANCEL"; date: Date; newDate: Date | null; newStart: string | null; newEnd: string | null }, label: string) =>
  r.kind === "CANCEL"
    ? `${label} on ${ymd(r.date)} is a holiday. Attendance for that class is blocked that day.`
    : `${label} moves from ${ymd(r.date)} to ${r.newDate ? ymd(r.newDate) : "the new date"}, ${r.newStart ?? ""}–${r.newEnd ?? ""}. Take attendance on the new date.`;

/** One request, with what the admin needs to decide: the class, its date(s), who asked, and the outcome so far. */
classDayAdminRouter.get("/:id", async (req, res) => {
  const id = idParam(req.params.id, "That request");
  const r = await db().classDayRequest.findUnique({ where: { id }, include: { staff: { select: { name: true } }, ...slotInclude } });
  if (!r) throw notFound("That request");
  const ta = r.slot.teachingAssignment;
  res.json({
    id: r.id,
    kind: r.kind,
    status: r.status,
    resolution: r.resolution,
    decisionNote: r.decisionNote,
    reason: r.reason,
    staffName: r.staff.name,
    label: classLabel(ta.grade, ta.course.name, ta.subject),
    slotId: r.slotId,
    date: ymd(r.date),
    newDate: r.newDate ? ymd(r.newDate) : null,
    newStart: r.newStart,
    newEnd: r.newEnd,
    startTime: r.slot.startTime,
    endTime: r.slot.endTime,
    allocated: r.status === "PENDING" ? await allocationFor(r.slotId, r.date, r.id) : null,
    requestedAt: r.requestedAt,
  });
});

classDayAdminRouter.post("/:id/approve", async (req, res) => {
  const a = actor(req);
  const id = idParam(req.params.id, "That request");
  const r = await db().classDayRequest.findUnique({ where: { id }, include: { staff: { select: { name: true, status: true } }, ...slotInclude } });
  if (!r) throw notFound("That request");
  if (r.status !== "PENDING") throw conflict("This request has already been decided.");
  if (r.staff.status !== "ACTIVE") throw conflict("This teacher's account isn't active. Activate it before approving.");
  const taken = await allocationFor(r.slotId, r.date, r.id);
  if (taken) throw conflict(taken);
  if (r.kind !== "CANCEL" && r.newDate && r.newStart && r.newEnd && (await teachesThen(r.staffId, ymd(r.newDate), r.newStart, r.newEnd, ymd(r.newDate) === ymd(r.date) ? r.slotId : undefined))) {
    throw conflict("The teacher now teaches at that time on the new date. Ask them to send a new request.");
  }
  const ta = r.slot.teachingAssignment;
  const label = classLabel(ta.grade, ta.course.name, ta.subject);
  await db().classDayRequest.update({ where: { id }, data: { status: "APPROVED", reviewedAt: new Date(), reviewedById: a.id, decisionNote: null, resolution: r.kind === "CANCEL" ? "HOLIDAY" : null } });
  await audit(req, {
    area: "APPROVALS",
    action: "classday.approve",
    summary: `approved ${r.staff.name}'s ${KIND_WORD[r.kind]} for ${label} on ${ymd(r.date)}`,
    entityType: "ClassDayRequest",
    entityId: id,
    fromLabel: "Pending",
    toLabel: "Approved",
  });
  await notifyUsers([r.staffId], { category: "CLASSES", title: `Your ${KIND_WORD[r.kind]} is approved`, body: outcome(r, label), actionLabel: "View", href: "/staff/requests" });
  res.json({ ok: true });
});

classDayAdminRouter.post("/:id/reject", async (req, res) => {
  const a = actor(req);
  const id = idParam(req.params.id, "That request");
  const { note } = parseBody(z.object({ note: z.string().trim().max(500).default("") }).strict(), req.body);
  const r = await db().classDayRequest.findUnique({ where: { id }, include: { staff: { select: { name: true } }, ...slotInclude } });
  if (!r) throw notFound("That request");
  if (r.status !== "PENDING") throw conflict("This request has already been decided.");
  const ta = r.slot.teachingAssignment;
  const label = classLabel(ta.grade, ta.course.name, ta.subject);
  await db().classDayRequest.update({ where: { id }, data: { status: "REJECTED", reviewedAt: new Date(), reviewedById: a.id, decisionNote: note || null } });
  await audit(req, {
    area: "APPROVALS",
    action: "classday.reject",
    summary: `rejected ${r.staff.name}'s ${KIND_WORD[r.kind]} for ${label} on ${ymd(r.date)}`,
    entityType: "ClassDayRequest",
    entityId: id,
    fromLabel: "Pending",
    toLabel: "Rejected",
  });
  await notifyUsers([r.staffId], {
    category: "CLASSES",
    title: `Your ${KIND_WORD[r.kind]} was not approved`,
    body: `${label} on ${ymd(r.date)} stays as timetabled.${note ? ` Note: ${note}` : ""}`,
    actionLabel: "View",
    href: "/staff/requests",
  });
  res.json({ ok: true });
});
