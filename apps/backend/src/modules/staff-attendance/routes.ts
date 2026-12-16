import { Router } from "express";
import * as z from "zod";
import { dbDate, todayIst } from "../../lib/dates";
import { db } from "../../lib/db";
import { badRequest } from "../../lib/errors";
import { actor, authenticate, requireRole } from "../../middleware/auth";
import { parseBody, parseQuery, zDate, zId } from "../../middleware/validate";
import { audit } from "../../services/audit";

/**
 * Staff attendance, marked by the admin by hand, one mark per staff member per day. Approved staff leave is
 * suggested as Leave until the admin saves the day. A saved mark is changed by saving it again (logged as a correction).
 */
export const staffAttendanceRouter = Router();
staffAttendanceRouter.use(authenticate, requireRole("ADMIN"));

/** Staff who can be marked (not disabled, rejected or still waiting for approval). */
const STAFF_STATUSES = ["ACTIVE", "INVITED", "NO_LOGIN"] as const;
const MARKS = ["PRESENT", "ABSENT", "LEAVE"] as const;

staffAttendanceRouter.get("/", async (req, res) => {
  const { date } = parseQuery(z.object({ date: zDate }), req.query);
  const day = dbDate(date);
  const [staff, records, leaves] = await Promise.all([
    db().user.findMany({ where: { role: "STAFF", status: { in: [...STAFF_STATUSES] } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db().staffAttendance.findMany({ where: { date: day } }),
    db().leaveRequest.findMany({ where: { kind: "STAFF", status: "APPROVED", fromDate: { lte: day }, toDate: { gte: day } }, select: { staffId: true } }),
  ]);
  // Staff who teach that weekday, or cover a class on that date. Only these can be marked.
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const [slotsToday, coversToday] = await Promise.all([
    db().timetableSlot.findMany({ where: { day: weekday }, select: { teachingAssignment: { select: { staffId: true } } } }),
    db().timetableCover.findMany({ where: { date: day }, select: { staffId: true } }),
  ]);
  const withClass = new Set([...slotsToday.map((x) => x.teachingAssignment.staffId), ...coversToday.map((c) => c.staffId)]);
  const byStaff = new Map(records.map((r) => [r.staffId, r]));
  const onLeave = new Set(leaves.flatMap((l) => (l.staffId ? [l.staffId] : [])));
  res.json({
    date,
    future: date > todayIst(),
    rows: staff.map((s) => {
      const r = byStaff.get(s.id);
      return {
        staffId: s.id,
        name: s.name,
        status: r ? r.status : null,
        suggested: !r && onLeave.has(s.id) ? "LEAVE" : null,
        hasClass: withClass.has(s.id),
        weekday,
        saved: !!r,
        markedByName: r?.markedByName ?? null,
        markedAt: r?.markedAt ?? null,
      };
    }),
  });
});

const saveBody = z
  .object({
    date: zDate,
    entries: z.array(z.object({ staffId: zId, status: z.enum(MARKS) }).strict()).min(1).max(300),
  })
  .strict();

staffAttendanceRouter.put("/", async (req, res) => {
  const a = actor(req);
  const body = parseBody(saveBody, req.body);
  if (body.date > todayIst()) throw badRequest("Attendance can't be marked for a future date.");
  const day = dbDate(body.date);
  const ids = [...new Set(body.entries.map((e) => e.staffId))];
  const staff = await db().user.findMany({ where: { id: { in: ids }, role: "STAFF", status: { in: [...STAFF_STATUSES] } }, select: { id: true, name: true } });
  if (staff.length !== ids.length) throw badRequest("Some of these people aren't on the staff list.");
  const names = new Map(staff.map((s) => [s.id, s.name]));
  const existing = new Map((await db().staffAttendance.findMany({ where: { date: day, staffId: { in: ids } } })).map((r) => [r.staffId, r]));

  let saved = 0;
  const corrections: string[] = [];
  await db().$transaction(async (tx) => {
    for (const e of body.entries) {
      const prev = existing.get(e.staffId);
      if (prev?.status === e.status) continue;
      await tx.staffAttendance.upsert({
        where: { staffId_date: { staffId: e.staffId, date: day } },
        create: { staffId: e.staffId, date: day, status: e.status, markedById: a.id, markedByName: a.name },
        update: { status: e.status, markedById: a.id, markedByName: a.name, markedAt: new Date() },
      });
      saved++;
      if (prev) corrections.push(`${names.get(e.staffId) ?? "Staff"}: ${prev.status} → ${e.status}`);
    }
  });
  if (saved) {
    await audit(req, {
      area: "STAFF",
      action: corrections.length ? "staffattendance.correct" : "staffattendance.mark",
      summary: corrections.length ? `corrected staff attendance for ${body.date}: ${corrections.join("; ")}` : `marked staff attendance for ${body.date}: ${saved} staff`,
    });
  }
  res.json({ saved, corrections: corrections.length });
});
