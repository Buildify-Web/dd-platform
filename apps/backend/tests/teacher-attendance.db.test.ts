import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { db, disconnectDb } from "../src/lib/db";
import { hashPassword } from "../src/lib/crypto";
import { dbDate, todayIst } from "../src/lib/dates";
import { resetAllLimits } from "../src/modules/auth/limits";
import { TEST_INTERNAL_KEY, useTestEnv } from "./helpers";

/**
 * Teacher attendance, per class: one mark per student, per class, per day. A student in two classes on one day
 * has two marks. Runs only when TEST_DATABASE_URL is set (tables are wiped):
 *   TEST_DATABASE_URL=postgresql://…/dd_auth_test pnpm --filter @dd/backend test
 */
const enabled = !!process.env.TEST_DATABASE_URL;
const PASSWORD = "AttendanceTeacher1";

describe.skipIf(!enabled)("teacher attendance per class (database)", () => {
  let app: ReturnType<typeof createApp>;
  let token = "";
  let otherToken = "";
  let mathId = "";
  let tamilId = "";
  let asha = "";
  let bala = "";
  let chitra = "";
  const today = todayIst();
  const weekday = dbDate(today).getUTCDay();

  const auth = (req: request.Test, t: string) => req.set("x-internal-key", TEST_INTERNAL_KEY).set("x-client-ip", "203.0.113.50").set("Authorization", `Bearer ${t}`);
  const get = (path: string, t: string) => auth(request(app).get(path), t);
  const put = (path: string, t: string, body: object) => auth(request(app).put(path), t).send(body);

  async function signIn(email: string) {
    const res = await request(app)
      .post("/v1/auth/login")
      .set("x-internal-key", TEST_INTERNAL_KEY)
      .set("x-client-ip", "203.0.113.50")
      .send({ email, password: PASSWORD, portal: "staff", rememberMe: true });
    expect(res.status).toBe(200);
    return res.body.token as string;
  }

  beforeAll(async () => {
    useTestEnv();
    app = createApp();
    resetAllLimits();
    // Static statement, no input. The test database is throwaway.
    await db().$executeRawUnsafe(
      `TRUNCATE "AttendanceRecord", "TimetableSlot", "TeachingAssignment", "StudentSubject", "Enrolment", "Course", "Student", "Session", "AuthToken", "PasswordHistory", "AuthEvent", "User" CASCADE`,
    );
    const passwordHash = await hashPassword(PASSWORD);
    const teacher = await db().user.create({ data: { email: "att.teacher@example.test", name: "Att Teacher", role: "STAFF", status: "ACTIVE", passwordHash } });
    await db().user.create({ data: { email: "att.other@example.test", name: "Other Teacher", role: "STAFF", status: "ACTIVE", passwordHash } });

    const math = await db().course.create({ data: { name: "Mathematics", category: "SUBJECT", grades: ["GRADE_9"], monthlyFee: 2400 } });
    const tamil = await db().course.create({ data: { name: "Tamil", category: "SUBJECT", grades: ["GRADE_9"], monthlyFee: 900 } });
    mathId = math.id;
    tamilId = tamil.id;

    const a = await db().student.create({ data: { code: "DD-A001", name: "Asha Devi", grade: "GRADE_9", mobile: "9000000301" } });
    const b = await db().student.create({ data: { code: "DD-A002", name: "Bala Kumar", grade: "GRADE_9", mobile: "9000000302" } });
    const c = await db().student.create({ data: { code: "DD-A003", name: "Chitra Rao", grade: "GRADE_9", mobile: "9000000303" } });
    asha = a.id;
    bala = b.id;
    chitra = c.id;
    // Asha and Bala are named to this teacher; Chitra is not. Asha is in Maths and Tamil; Bala and Chitra in Maths only.
    for (const s of [a, b]) await db().studentSubject.create({ data: { studentId: s.id, subject: "Maths", staffId: teacher.id } });
    await db().enrolment.create({ data: { studentId: a.id, courseId: math.id } });
    await db().enrolment.create({ data: { studentId: a.id, courseId: tamil.id } });
    await db().enrolment.create({ data: { studentId: b.id, courseId: math.id } });
    await db().enrolment.create({ data: { studentId: c.id, courseId: math.id } });

    // Two classes today for the teacher: Maths at 16:30 and Tamil at 18:00.
    const mathTa = await db().teachingAssignment.create({ data: { staffId: teacher.id, grade: "GRADE_9", courseId: math.id, subject: "" } });
    await db().timetableSlot.create({ data: { teachingAssignmentId: mathTa.id, day: weekday, startTime: "16:30", endTime: "17:30" } });
    const tamilTa = await db().teachingAssignment.create({ data: { staffId: teacher.id, grade: "GRADE_9", courseId: tamil.id, subject: "" } });
    await db().timetableSlot.create({ data: { teachingAssignmentId: tamilTa.id, day: weekday, startTime: "18:00", endTime: "19:00" } });

    token = await signIn("att.teacher@example.test");
    otherToken = await signIn("att.other@example.test");
  });

  afterAll(async () => {
    await disconnectDb();
  });

  it("lists the teacher's classes, each with its own student count", async () => {
    const res = await get("/v1/attendance/groups", token);
    expect(res.status).toBe(200);
    const byCourse = Object.fromEntries(res.body.groups.map((g: { courseName: string; studentCount: number }) => [g.courseName, g.studentCount]));
    expect(byCourse).toEqual({ Mathematics: 2, Tamil: 1 });
    expect((await get("/v1/attendance/groups", otherToken)).body.groups).toEqual([]);
  });

  it("the Maths sheet lists only the teacher's students in that class, at its start time", async () => {
    const res = await get(`/v1/attendance/sheet?grade=GRADE_9&courseId=${mathId}`, token);
    expect(res.status).toBe(200);
    expect(res.body.rows.map((r: { name: string }) => r.name)).toEqual(["Asha Devi", "Bala Kumar"]);
    expect(res.body.start).toBe("16:30");
    expect(res.body.starts).toEqual(["16:30"]);
    expect(res.body.counts.notMarked).toBe(2);
  });

  it("saves a class's marks and the sheet shows them", async () => {
    const save = await put("/v1/attendance/sheet", token, {
      date: today,
      grade: "GRADE_9",
      courseId: mathId,
      subject: "",
      start: "16:30",
      entries: [
        { studentId: asha, status: "PRESENT" },
        { studentId: bala, status: "ABSENT" },
      ],
    });
    expect(save.status).toBe(200);
    expect(save.body).toEqual({ saved: 2, unchanged: 0, corrections: 0, start: "16:30" });

    const sheet = await get(`/v1/attendance/sheet?date=${today}&grade=GRADE_9&courseId=${mathId}&start=16:30`, token);
    expect(Object.fromEntries(sheet.body.rows.map((r: { name: string; status: string }) => [r.name, r.status]))).toEqual({ "Asha Devi": "PRESENT", "Bala Kumar": "ABSENT" });
    expect(sheet.body.counts).toMatchObject({ present: 1, absent: 1, notMarked: 0 });
  });

  it("a student in two classes on one day has a separate mark in each", async () => {
    const save = await put("/v1/attendance/sheet", token, {
      date: today,
      grade: "GRADE_9",
      courseId: tamilId,
      subject: "",
      start: "18:00",
      entries: [{ studentId: asha, status: "ABSENT" }],
    });
    expect(save.status).toBe(200);
    const marks = await db().attendanceRecord.findMany({ where: { studentId: asha, date: dbDate(today) }, orderBy: { classStart: "asc" } });
    expect(marks.map((m) => [m.classStart, m.status])).toEqual([
      ["16:30", "PRESENT"],
      ["18:00", "ABSENT"],
    ]);
    const day = await get(`/v1/attendance/student/${asha}?from=${today}&to=${today}`, token);
    expect(day.body.days[0].rows.map((r: { label: string; classStart: string; status: string }) => [r.label, r.classStart, r.status])).toEqual([
      ["Mathematics", "16:30", "PRESENT"],
      ["Tamil", "18:00", "ABSENT"],
    ]);
  });

  it("a student who is not in the teacher's class cannot be marked, and nothing is saved", async () => {
    const res = await put("/v1/attendance/sheet", token, { date: today, grade: "GRADE_9", courseId: mathId, subject: "", start: "16:30", entries: [{ studentId: chitra, status: "PRESENT" }] });
    expect(res.status).toBe(403);
    expect(await db().attendanceRecord.count({ where: { studentId: chitra } })).toBe(0);
  });

  it("a teacher not assigned to the class gets 403 on its sheet, save and history", async () => {
    expect((await get(`/v1/attendance/sheet?grade=GRADE_9&courseId=${mathId}`, otherToken)).status).toBe(403);
    expect((await put("/v1/attendance/sheet", otherToken, { date: today, grade: "GRADE_9", courseId: mathId, subject: "", start: "16:30", entries: [{ studentId: asha, status: "ABSENT" }] })).status).toBe(403);
    expect((await get(`/v1/attendance/history?grade=GRADE_9&courseId=${mathId}`, otherToken)).status).toBe(403);
  });

  it("the history is per class: the last 30 days with the saved day's counts", async () => {
    const res = await get(`/v1/attendance/history?grade=GRADE_9&courseId=${mathId}`, token);
    expect(res.status).toBe(200);
    expect(res.body.days.length).toBeLessThanOrEqual(30);
    const day = res.body.days.find((d: { date: string }) => d.date === today);
    expect(day).toMatchObject({ present: 1, absent: 1, total: 2, saved: true, manual: 2 });
    expect(res.body.days.find((d: { saved: boolean }) => !d.saved)).toMatchObject({ present: 0, absent: 0, total: 2, manual: 0 });
  });

  it("only Present and Absent can be saved; leave is a badge, not a choice", async () => {
    const res = await put("/v1/attendance/sheet", token, { date: today, grade: "GRADE_9", courseId: mathId, subject: "", start: "16:30", entries: [{ studentId: asha, status: "LEAVE" }] });
    expect(res.status).toBe(400);
  });

  it("a class mark wins over a whole-day leave on the same day", async () => {
    await db().attendanceRecord.create({ data: { studentId: bala, date: dbDate(today), session: "DAY", classKey: "", classStart: "", status: "LEAVE", source: "LEAVE" } });
    const sheet = await get(`/v1/attendance/sheet?grade=GRADE_9&courseId=${mathId}&start=16:30`, token);
    expect(sheet.body.rows.find((r: { name: string }) => r.name === "Bala Kumar")).toMatchObject({ status: "ABSENT", saved: true });
  });

  it("a start time must be one of the class's start times that day", async () => {
    const res = await put("/v1/attendance/sheet", token, { date: today, grade: "GRADE_9", courseId: mathId, subject: "", start: "09:00", entries: [{ studentId: asha, status: "PRESENT" }] });
    expect(res.status).toBe(400);
  });
});
