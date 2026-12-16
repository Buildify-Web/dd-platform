import { clockLabel, gradeLabel } from "@dd/shared/domain";
import { Router } from "express";
import * as z from "zod";
import { addDays, dbDate, istWeekday, todayIst, ymd } from "../../lib/dates";
import { db } from "../../lib/db";
import { badRequest, conflict, notFound } from "../../lib/errors";
import { actor, authenticate, requireRole } from "../../middleware/auth";
import { parseBody, parseQuery, zDate, zId } from "../../middleware/validate";
import { audit } from "../../services/audit";
import { notifyUsers } from "../../services/notify";
import { classLabel, classStudentsWhere, staffClasses, teacherClasses } from "../../services/scope";

/**
 * /v1/me/timetable (staff): the teacher's own weekly timetable, one entry per time block, with the
 * class it belongs to. Admin sets it on the staff page; the teacher only reads it here.
 */
export const myTimetableRouter = Router();
myTimetableRouter.use(authenticate, requireRole("STAFF"));

myTimetableRouter.get("/", async (req, res) => {
  const a = actor(req);
  const classes = await teacherClasses(a.id);
  // Each class's session type: the one most of its students have (Offline on a tie).
  const modes = new Map<string, "ONLINE" | "OFFLINE">();
  for (const c of classes) {
    const rows = await db().student.groupBy({ by: ["sessionType"], where: classStudentsWhere(c, a.id), _count: { _all: true } });
    const online = rows.find((r) => r.sessionType === "ONLINE")?._count._all ?? 0;
    const offline = rows.find((r) => r.sessionType === "OFFLINE")?._count._all ?? 0;
    modes.set(c.key, online > offline ? "ONLINE" : "OFFLINE");
  }
  // Approved changes for the next 60 days: their moved or cancelled classes, and the classes they cover or are covered in.
  const from = dbDate(todayIst());
  const to = dbDate(addDays(todayIst(), 60));
  const slotInclude = { slot: { include: { teachingAssignment: { include: { course: { select: { name: true } }, staff: { select: { name: true } } } } } } } as const;
  const [dayRequests, covers] = await Promise.all([
    db().classDayRequest.findMany({ where: { status: "APPROVED", date: { gte: from, lte: to }, slot: { teachingAssignment: { staffId: a.id } } }, include: slotInclude }),
    db().timetableCover.findMany({
      where: { date: { gte: from, lte: to }, OR: [{ staffId: a.id }, { slot: { teachingAssignment: { staffId: a.id } } }] },
      include: { substitute: { select: { name: true } }, ...slotInclude },
    }),
  ]);
  type Change = { type: "MOVED" | "HOLIDAY" | "COVER"; slotId: string; date: string; label: string; time: string; newDate: string | null; newTime: string | null; other: string | null; takingIt: boolean };
  const changes: Change[] = [
    ...dayRequests.flatMap((r): Change[] => {
      const ta = r.slot.teachingAssignment;
      const base = { slotId: r.slotId, date: ymd(r.date), label: classLabel(ta.grade, ta.course.name, ta.subject), time: `${r.slot.startTime}–${r.slot.endTime}`, takingIt: false };
      if (r.kind === "CANCEL") return r.resolution === "HOLIDAY" ? [{ type: "HOLIDAY" as const, ...base, newDate: null, newTime: null, other: null }] : [];
      return [{ type: "MOVED" as const, ...base, newDate: r.newDate ? ymd(r.newDate) : null, newTime: r.newStart && r.newEnd ? `${r.newStart}–${r.newEnd}` : null, other: null }];
    }),
    ...covers.map((c): Change => {
      const ta = c.slot.teachingAssignment;
      const takingIt = c.staffId === a.id;
      return {
        type: "COVER" as const,
        slotId: c.slotId,
        date: ymd(c.date),
        label: classLabel(ta.grade, ta.course.name, ta.subject),
        time: `${c.slot.startTime}–${c.slot.endTime}`,
        newDate: null,
        newTime: null,
        other: takingIt ? `You take it instead of ${ta.staff.name}` : `Covered by ${c.substitute.name}`,
        takingIt,
      };
    }),
  ].sort((x, y) => x.date.localeCompare(y.date) || x.time.localeCompare(y.time));
  res.json({
    today: istWeekday(),
    todayDate: todayIst(),
    changes,
    slots: classes.flatMap((c) =>
      c.slots.map((s) => ({
        id: s.id,
        day: s.day,
        startTime: s.startTime,
        endTime: s.endTime,
        room: s.room,
        classKey: c.key,
        grade: c.grade,
        sessionType: modes.get(c.key) ?? "OFFLINE",
        title: c.subject || c.courseName,
        gradeLabel: gradeLabel(c.grade),
        studentCount: c.studentCount,
      })),
    ),
  });
});

/**
 * /v1/timetable (admin): every tutor's weekly timetable, and who takes each class on one date.
 * A cover replaces the usual tutor for that single date (for example, when the tutor is on leave).
 */
export const timetableAdminRouter = Router();
timetableAdminRouter.use(authenticate, requireRole("ADMIN"));

/** Staff who can be on the timetable (not disabled, rejected or still waiting for approval). */
const TIMETABLE_STATUSES = ["ACTIVE", "INVITED", "NO_LOGIN"] as const;

/** 0 = Sunday … 6 = Saturday, for a calendar date (YYYY-MM-DD). */
const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

timetableAdminRouter.get("/", async (req, res) => {
  const { date } = parseQuery(z.object({ date: zDate }), req.query);
  const staff = await db().user.findMany({
    where: { role: "STAFF", status: { in: [...TIMETABLE_STATUSES] } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const classes = await Promise.all(staff.map((s) => staffClasses(s.id)));
  const covers = await db().timetableCover.findMany({ where: { date: dbDate(date) }, include: { substitute: { select: { name: true } } } });
  const day = dbDate(date);
  const [leaves, dayChanges] = await Promise.all([
    db().leaveRequest.findMany({ where: { kind: "STAFF", status: "APPROVED", fromDate: { lte: day }, toDate: { gte: day } }, select: { staffId: true } }),
    db().classDayRequest.findMany({ where: { status: "APPROVED", date: day }, select: { slotId: true, kind: true, newDate: true, newStart: true, newEnd: true } }),
  ]);
  const onLeave = leaves.flatMap((l) => (l.staffId ? [l.staffId] : []));
  const classDays = dayChanges.map((c) => ({ slotId: c.slotId, kind: c.kind, newDate: c.newDate ? ymd(c.newDate) : null, newStart: c.newStart, newEnd: c.newEnd }));
  res.json({
    date,
    weekday: weekdayOf(date),
    staff: staff.map((s, i) => ({
      id: s.id,
      name: s.name,
      slots: (classes[i] ?? []).flatMap((c) =>
        c.slots.map((sl) => ({ id: sl.id, day: sl.day, startTime: sl.startTime, endTime: sl.endTime, room: sl.room, title: c.subject || c.courseName, gradeLabel: gradeLabel(c.grade) })),
      ),
    })),
    covers: covers.map((c) => ({ slotId: c.slotId, staffId: c.staffId, staffName: c.substitute.name })),
    onLeave,
    classDays,
  });
});

const coverBody = z.object({ slotId: zId, date: zDate, staffId: z.union([zId, z.literal("")]) }).strict();

/** Sets (or, with an empty staffId, clears) who takes one class on one date. */
timetableAdminRouter.put("/cover", async (req, res) => {
  const a = actor(req);
  const body = parseBody(coverBody, req.body);
  const slot = await db().timetableSlot.findUnique({
    where: { id: body.slotId },
    include: { teachingAssignment: { select: { staffId: true, grade: true, subject: true, course: { select: { name: true } } } } },
  });
  if (!slot) throw notFound("That class time");
  if (weekdayOf(body.date) !== slot.day) throw badRequest("That class is not on this day of the week.", { date: "Pick a date that falls on the same weekday." });
  const day = dbDate(body.date);
  const label = classLabel(slot.teachingAssignment.grade, slot.teachingAssignment.course.name, slot.teachingAssignment.subject);
  const when = `${body.date}, ${clockLabel(slot.startTime)} – ${clockLabel(slot.endTime)}`;
  if (!body.staffId) {
    const prev = await db().timetableCover.findFirst({ where: { slotId: slot.id, date: day }, include: { substitute: { select: { id: true, name: true } } } });
    await db().timetableCover.deleteMany({ where: { slotId: slot.id, date: day } });
    if (prev) {
      await notifyUsers([prev.staffId, slot.teachingAssignment.staffId], { category: "CLASSES", title: `${label} is back with its usual tutor`, body: `The cover for ${label} on ${when} is removed. The class is with its usual tutor again.` });
    }
    await audit(req, { area: "STAFF", action: "timetable.cover", summary: `put the usual tutor back on ${body.date}`, entityType: "TimetableSlot", entityId: slot.id });
    res.json({ ok: true });
    return;
  }
  if (body.staffId === slot.teachingAssignment.staffId) throw badRequest("That is already the usual tutor.", { staffId: "Pick a different tutor." });
  const sub = await db().user.findFirst({ where: { id: body.staffId, role: "STAFF", status: { in: [...TIMETABLE_STATUSES] } }, select: { id: true, name: true } });
  if (!sub) throw badRequest("That tutor is not active.", { staffId: "Pick an active tutor." });
  // The cover must not clash with a class the tutor already teaches at that time, or covers on that date.
  const busyRegular = await db().timetableSlot.count({
    where: { day: slot.day, startTime: { lt: slot.endTime }, endTime: { gt: slot.startTime }, teachingAssignment: { staffId: sub.id } },
  });
  const busyCover = await db().timetableCover.count({
    where: { staffId: sub.id, date: day, slotId: { not: slot.id }, slot: { day: slot.day, startTime: { lt: slot.endTime }, endTime: { gt: slot.startTime } } },
  });
  if (busyRegular + busyCover > 0) throw conflict(`${sub.name} already teaches at that time on ${body.date}.`);
  await db().timetableCover.upsert({
    where: { slotId_date: { slotId: slot.id, date: day } },
    create: { slotId: slot.id, date: day, staffId: sub.id, createdById: a.id },
    update: { staffId: sub.id, createdById: a.id },
  });
  // A cancel request for this class on this date is answered by this cover: the class goes ahead with them.
  await db().classDayRequest.updateMany({
    where: { slotId: slot.id, date: day, kind: "CANCEL", status: "PENDING" },
    data: { status: "APPROVED", resolution: "COVERED", reviewedAt: new Date(), reviewedById: a.id, decisionNote: `Covered by ${sub.name}` },
  });
  await audit(req, { area: "STAFF", action: "timetable.cover", summary: `${sub.name} takes the class on ${body.date} instead of the usual tutor`, entityType: "TimetableSlot", entityId: slot.id });
  const usual = await db().user.findUnique({ where: { id: slot.teachingAssignment.staffId }, select: { name: true } });
  await notifyUsers([sub.id], { category: "CLASSES", title: `You are covering ${label}`, body: `${label} on ${when}. You take the class that day instead of ${usual?.name ?? "the usual tutor"}.` });
  await notifyUsers([slot.teachingAssignment.staffId], { category: "CLASSES", title: `${label} is covered`, body: `${sub.name} takes ${label} on ${when}, instead of you.` });
  res.json({ ok: true });
});
