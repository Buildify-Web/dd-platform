import type { AttendanceStatus } from "@dd/db";
import { attendanceStatusLabel, gradeLabel } from "@dd/shared/domain";
import { Router } from "express";
import * as z from "zod";
import { addDays, dbDate, istTime, todayIst, ymd } from "../../lib/dates";
import { db } from "../../lib/db";
import { badRequest, forbidden } from "../../lib/errors";
import { actor, portalUser } from "../../middleware/auth";
import { parseBody, parseQuery, zDate, zId } from "../../middleware/validate";
import { audit } from "../../services/audit";
import { WHOLE_DAY, chooseStart, classStartsOn, isClassTime, keyOf, parseClassKey } from "../../services/attendance";
import { notifyParents } from "../../services/notify";
import { assertClassAccess, assertStudentAccess, attendanceTutorFor, classDayStatus, classStudentsWhere, staffClasses, teacherOf } from "../../services/scope";
import { zGrade, zSubject } from "../common";

/**
 * /v1/attendance: the "Mark attendance" sheet, per class (admin and staff).
 * One mark per student, per class, per day. A student appears only in the classes they are enrolled in.
 * Staff mark Present or Absent. An RFID gate tap or an approved leave shows as a badge on the sheet.
 * Parents are notified straight away when their child is marked Absent in a class.
 */
export const attendanceRouter = Router();
attendanceRouter.use(portalUser);

const classQuery = z.object({ grade: zGrade, courseId: zId, subject: zSubject });
const startParam = z.string().refine((v) => v === "" || isClassTime(v), "Use HH:mm.").optional();

/** One class for one day: its students, the day's start times, and the marks saved. */
attendanceRouter.get("/sheet", async (req, res) => {
  const a = actor(req);
  const q = parseQuery(classQuery.extend({ date: zDate.default(() => todayIst()), start: startParam }), req.query);
  // Admin sees every student of the class; a teacher sees their own students (or the ones they cover that day).
  const tutor = await attendanceTutorFor(a, q, q.date);
  if (q.date > todayIst()) throw badRequest("Attendance can't be marked for a future date.");
  const starts = await classStartsOn(q, q.date);
  const start = chooseStart(starts, q.start);
  const key = keyOf(q);
  const students = await db().student.findMany({
    where: classStudentsWhere(q, tutor),
    orderBy: [{ rollNo: "asc" }, { name: "asc" }],
    select: { id: true, name: true, rollNo: true },
  });
  const ids = students.map((s) => s.id);
  const date = dbDate(q.date);
  const [classRecords, dayRecords, leaves, course] = await Promise.all([
    db().attendanceRecord.findMany({ where: { studentId: { in: ids }, date, classKey: key, classStart: start } }),
    db().attendanceRecord.findMany({ where: { studentId: { in: ids }, date, ...WHOLE_DAY } }),
    db().leaveRequest.findMany({ where: { studentId: { in: ids }, status: { in: ["APPROVED", "PENDING"] }, fromDate: { lte: date }, toDate: { gte: date } } }),
    db().course.findUnique({ where: { id: q.courseId }, select: { name: true } }),
  ]);
  const byStudent = new Map(classRecords.map((r) => [r.studentId, r]));
  const dayByStudent = new Map(dayRecords.map((r) => [r.studentId, r]));
  const rows = students.map((st) => {
    const r = byStudent.get(st.id);
    const day = dayByStudent.get(st.id);
    const leave = leaves.find((l) => l.studentId === st.id);
    const approved = leave?.status === "APPROVED" || day?.status === "LEAVE";
    // A class mark wins. A gate tap that day pre-fills Present; approved leave is shown as a badge, not a choice.
    const prefill: AttendanceStatus | null = day?.status === "PRESENT" ? "PRESENT" : approved ? "LEAVE" : null;
    let source: string;
    if (r?.source === "MANUAL") source = `Manual · ${r.markedByName ?? "Staff"}`;
    else if (day?.source === "RFID" && day.rfidAt) source = `RFID · ${istTime(day.rfidAt)}${day.late ? " · Late" : ""}`;
    else if (approved) source = "Leave approved";
    else source = "No mark";
    return {
      studentId: st.id,
      name: st.name,
      rollNo: st.rollNo,
      status: (r?.status ?? prefill) as AttendanceStatus | null,
      saved: !!r,
      source,
      rfidAt: day?.rfidAt ?? null,
      leave: leave ? (leave.status === "APPROVED" ? "Approved leave" : "Leave applied") : null,
    };
  });
  const dayStatus = q.courseId ? await classDayStatus(q.grade, q.courseId, q.date) : null;
  const count = (st: AttendanceStatus | null) => rows.filter((r) => r.status === st).length;
  res.json({
    date: q.date,
    grade: q.grade,
    gradeLabel: gradeLabel(q.grade),
    courseId: q.courseId,
    subject: q.subject,
    courseName: course?.name ?? "",
    start,
    starts,
    counts: { present: count("PRESENT"), absent: count("ABSENT"), leave: count("LEAVE"), notMarked: count(null) },
    rows,
    dayStatus,
  });
});

const saveBody = z
  .object({
    date: zDate,
    grade: zGrade,
    courseId: zId,
    subject: zSubject,
    start: z.string().refine((v) => v === "" || isClassTime(v), "Use HH:mm."),
    entries: z
      .array(z.object({ studentId: zId, status: z.enum(["PRESENT", "ABSENT"]) }).strict())
      .min(1, { error: "Mark at least one student." })
      .max(300),
  })
  .strict();

/** Saves one class's marks for one day. Only students enrolled in that class can be marked. */
attendanceRouter.put("/sheet", async (req, res) => {
  const a = actor(req);
  const body = parseBody(saveBody, req.body);
  const tutor = await attendanceTutorFor(a, body, body.date);
  if (body.date > todayIst()) throw badRequest("Attendance can't be marked for a future date.");
  // A holiday or a class moved away from this date is not marked on it.
  if (await classDayStatus(body.grade, body.courseId, body.date)) {
    throw badRequest("Attendance is blocked for this class on this date. It is a holiday or has been moved.");
  }
  const starts = await classStartsOn(body, body.date);
  const start = chooseStart(starts, body.start);
  const key = keyOf(body);
  const allowed = new Set((await db().student.findMany({ where: classStudentsWhere(body, tutor), select: { id: true } })).map((s) => s.id));
  if (body.entries.some((e) => !allowed.has(e.studentId))) throw forbidden("Some students aren't in this class.");

  const date = dbDate(body.date);
  const existing = new Map(
    (await db().attendanceRecord.findMany({ where: { date, classKey: key, classStart: start, studentId: { in: body.entries.map((e) => e.studentId) } } })).map((r) => [r.studentId, r]),
  );
  const changed = body.entries.filter((e) => existing.get(e.studentId)?.status !== e.status);
  const corrections: { studentId: string; from: AttendanceStatus; to: AttendanceStatus }[] = [];
  const newlyAbsent: string[] = [];

  await db().$transaction(async (tx) => {
    for (const e of changed) {
      const prev = existing.get(e.studentId);
      if (prev) corrections.push({ studentId: e.studentId, from: prev.status, to: e.status });
      if (e.status === "ABSENT") newlyAbsent.push(e.studentId);
      await tx.attendanceRecord.upsert({
        where: { studentId_date_classKey_classStart: { studentId: e.studentId, date, classKey: key, classStart: start } },
        create: { studentId: e.studentId, date, session: "DAY", classKey: key, classStart: start, status: e.status, source: "MANUAL", markedById: a.id, markedByName: a.name },
        update: { status: e.status, source: "MANUAL", markedById: a.id, markedByName: a.name, markedAt: new Date() },
      });
    }
  });

  const course = await db().course.findUnique({ where: { id: body.courseId }, select: { name: true } });
  const className = `${gradeLabel(body.grade)} · ${body.subject || course?.name || ""}`;
  const label = `${className}${start ? ` · ${start}` : ""} · ${body.date}`;
  if (corrections.length) {
    const names = new Map((await db().student.findMany({ where: { id: { in: corrections.map((c) => c.studentId) } }, select: { id: true, name: true } })).map((s) => [s.id, s.name]));
    await audit(req, {
      area: "ATTENDANCE",
      action: "attendance.correct",
      summary: `corrected attendance for ${corrections.length === 1 ? names.get(corrections[0]!.studentId) : `${corrections.length} students`} (${label})`,
      entityType: "Attendance",
      entityId: `${key}:${start}:${body.date}`,
      fromLabel: corrections.length === 1 ? attendanceStatusLabel[corrections[0]!.from] : null,
      toLabel: corrections.length === 1 ? attendanceStatusLabel[corrections[0]!.to] : null,
      before: corrections.map((c) => ({ student: names.get(c.studentId), status: c.from })),
      after: corrections.map((c) => ({ student: names.get(c.studentId), status: c.to })),
    });
  }
  if (changed.length > corrections.length)
    await audit(req, { area: "ATTENDANCE", action: "attendance.mark", summary: `marked attendance for ${label}`, entityType: "Attendance", entityId: `${key}:${start}:${body.date}` });
  if (newlyAbsent.length)
    await notifyParents(newlyAbsent, {
      category: "ATTENDANCE",
      title: "Marked absent",
      body: `Your child was marked absent in ${body.subject || course?.name || "class"} on ${body.date}. If this is wrong, please contact the centre.`,
    });
  res.json({ saved: changed.length, unchanged: body.entries.length - changed.length, corrections: corrections.length, start });
});

/** The classes this login marks attendance for. Admin picks a class instead. */
attendanceRouter.get("/groups", async (req, res) => {
  const a = actor(req);
  if (a.isAdmin) return res.json({ groups: [] });
  const classes = await staffClasses(a.id);
  res.json({
    groups: classes.map((c) => ({
      key: c.key,
      grade: c.grade,
      courseId: c.courseId,
      subject: c.subject,
      courseName: c.courseName,
      label: c.label,
      studentCount: c.studentCount,
      slots: c.slots,
    })),
  });
});

/** The last 30 days for one class: counts per day, and whether the day was saved. */
attendanceRouter.get("/history", async (req, res) => {
  const a = actor(req);
  const q = parseQuery(classQuery, req.query);
  await assertClassAccess(a, q);
  const from = dbDate(addDays(todayIst(), -29));
  const today = dbDate(todayIst());
  const ids = (await db().student.findMany({ where: classStudentsWhere(q, teacherOf(a)), select: { id: true } })).map((s) => s.id);
  const records = await db().attendanceRecord.findMany({
    where: { studentId: { in: ids }, classKey: keyOf(q), date: { gte: from, lte: today } },
    select: { date: true, status: true, source: true },
  });
  const byDay = new Map<string, { present: number; absent: number; manual: number }>();
  for (const r of records) {
    const key = ymd(r.date);
    const d = byDay.get(key) ?? { present: 0, absent: 0, manual: 0 };
    if (r.status === "PRESENT") d.present++;
    if (r.status === "ABSENT") d.absent++;
    if (r.source === "MANUAL") d.manual++;
    byDay.set(key, d);
  }
  const days = [];
  for (let i = 29; i >= 0; i--) {
    const day = addDays(todayIst(), -i);
    const d = byDay.get(day);
    days.push({ date: day, present: d?.present ?? 0, absent: d?.absent ?? 0, total: ids.length, saved: !!d, manual: d?.manual ?? 0 });
  }
  res.json({ grade: q.grade, courseId: q.courseId, subject: q.subject, days: days.reverse() });
});

const studentDayQuery = z.object({ from: zDate.optional(), to: zDate.optional() });

/**
 * One student's day-by-day attendance: every class on each day with its mark. Defaults to the last 30 days.
 * Each class is its own row, so two classes on one day are two rows.
 */
attendanceRouter.get("/student/:studentId", async (req, res) => {
  const a = actor(req);
  const studentId = zId.parse(req.params.studentId);
  await assertStudentAccess(a, studentId);
  const q = parseQuery(studentDayQuery, req.query);
  const to = q.to ?? todayIst();
  const from = q.from ?? addDays(to, -29);
  if (from > to) throw badRequest("The start date is after the end date.");
  const records = await db().attendanceRecord.findMany({
    where: { studentId, date: { gte: dbDate(from), lte: dbDate(to) } },
    orderBy: [{ date: "desc" }, { classStart: "asc" }],
  });
  const courseIds = [...new Set(records.map((r) => parseClassKey(r.classKey)?.courseId).filter((x): x is string => !!x))];
  const names = new Map((await db().course.findMany({ where: { id: { in: courseIds } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]));
  const byDate = new Map<string, unknown[]>();
  for (const r of records) {
    const parts = parseClassKey(r.classKey);
    const row = {
      classKey: r.classKey || null,
      label: r.classKey ? parts?.subject || names.get(parts?.courseId ?? "") || "Class" : "Whole day",
      classStart: r.classStart || null,
      status: r.status,
      source: r.source,
      late: r.late,
      rfidAt: r.rfidAt,
      markedByName: r.markedByName,
    };
    const key = ymd(r.date);
    byDate.set(key, [...(byDate.get(key) ?? []), row]);
  }
  res.json({ studentId, from, to, days: [...byDate.entries()].map(([date, rows]) => ({ date, rows })) });
});

/** Today at a glance (admin dashboard): students with a Present or Absent mark today, and approved leave. */
attendanceRouter.get("/today", async (_req, res) => {
  const date = dbDate(todayIst());
  const active = await db().student.count({ where: { status: "ACTIVE" } });
  const marks = await db().attendanceRecord.findMany({ where: { date }, select: { studentId: true, status: true } });
  const latest = new Map<string, AttendanceStatus>();
  for (const m of marks) if (m.status === "PRESENT" || !latest.has(m.studentId)) latest.set(m.studentId, m.status);
  const count = (st: AttendanceStatus) => [...latest.values()].filter((v) => v === st).length;
  res.json({ active, present: count("PRESENT"), absent: count("ABSENT"), leave: count("LEAVE"), marks: marks.length });
});
