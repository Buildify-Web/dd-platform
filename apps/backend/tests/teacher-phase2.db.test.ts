import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { db, disconnectDb } from "../src/lib/db";
import { hashPassword } from "../src/lib/crypto";
import { addDays, todayIst } from "../src/lib/dates";
import { resetAllLimits } from "../src/modules/auth/limits";
import { TEST_INTERNAL_KEY, useTestEnv } from "./helpers";

/**
 * Teacher features (Phase 2): homework review, marks, question papers, assignments, parents' leave for
 * the teacher's students, and the notification inbox. Every route is checked for the teacher's scope.
 * Runs only when TEST_DATABASE_URL is set (tables are wiped):
 *   TEST_DATABASE_URL=postgresql://…/dd_auth_test pnpm --filter @dd/backend test
 */
const enabled = !!process.env.TEST_DATABASE_URL;
const PASSWORD = "PhaseTwoTeacher1";
const PDF = Buffer.from("%PDF-1.4\n%phase two test\n%%EOF\n");

describe.skipIf(!enabled)("teacher phase 2 (database)", () => {
  let app: ReturnType<typeof createApp>;
  let token = "";
  let otherToken = "";
  let teacherId = "";
  let courseId = "";
  let asha = "";
  let chitra = "";
  let homeworkId = "";
  let submissionId = "";

  const auth = (req: request.Test, t: string) => req.set("x-internal-key", TEST_INTERNAL_KEY).set("x-client-ip", "203.0.113.70").set("Authorization", `Bearer ${t}`);
  const get = (path: string, t = token) => auth(request(app).get(path), t);
  const post = (path: string, body: object, t = token) => auth(request(app).post(path), t).send(body);
  const put = (path: string, body: object, t = token) => auth(request(app).put(path), t).send(body);

  async function upload(t: string, purpose: string, name: string) {
    const res = await auth(request(app).post(`/v1/files?purpose=${purpose}`), t)
      .set("Content-Type", "application/octet-stream")
      .set("X-File-Name", encodeURIComponent(name))
      .send(PDF);
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  async function signIn(email: string) {
    const res = await request(app)
      .post("/v1/auth/login")
      .set("x-internal-key", TEST_INTERNAL_KEY)
      .set("x-client-ip", "203.0.113.70")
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
      `TRUNCATE "LeaveRequest", "Notification", "QuestionPaper", "Assignment", "HomeworkSubmission", "Homework", "Mark", "Test", "StoredFile", "ClassUpdate", "AttendanceRecord", "TimetableSlot", "TeachingAssignment", "StudentSubject", "Enrolment", "Course", "Student", "Session", "AuthToken", "PasswordHistory", "AuthEvent", "User" CASCADE`,
    );
    const passwordHash = await hashPassword(PASSWORD);
    const teacher = await db().user.create({ data: { email: "p2.teacher@example.test", name: "Phase Teacher", role: "STAFF", status: "ACTIVE", passwordHash } });
    teacherId = teacher.id;
    await db().user.create({ data: { email: "p2.other@example.test", name: "Other Teacher", role: "STAFF", status: "ACTIVE", passwordHash } });

    const course = await db().course.create({
      data: { name: "Mathematics", category: "SUBJECT", grades: ["GRADE_9", "GRADE_3", "GRADE_10"], monthlyFee: 2400, subjects: ["Maths"], gradeSubjects: { GRADE_9: ["Maths"], GRADE_3: ["Maths"], GRADE_10: ["Maths"] } },
    });
    courseId = course.id;
    // Teaches Maths in Grade 10 too (no students there yet), so assignments can be shared with the class.
    await db().teachingAssignment.create({ data: { staffId: teacher.id, grade: "GRADE_10", courseId: course.id, subject: "Maths" } });

    const a = await db().student.create({ data: { code: "DD-P001", name: "Asha Devi", grade: "GRADE_9", mobile: "9000000501" } });
    const c = await db().student.create({ data: { code: "DD-P002", name: "Chitra Rao", grade: "GRADE_9", mobile: "9000000502" } });
    asha = a.id;
    chitra = c.id;
    // Asha is named to this teacher (Maths); Chitra is not.
    await db().studentSubject.create({ data: { studentId: a.id, subject: "Maths", staffId: teacher.id } });
    for (const s of [a, c]) await db().enrolment.create({ data: { studentId: s.id, courseId: course.id } });

    token = await signIn("p2.teacher@example.test");
    otherToken = await signIn("p2.other@example.test");
  });

  afterAll(async () => {
    await disconnectDb();
  });

  describe("homework review", () => {
    it("a parent's submission for the teacher's class waits for review, and other teachers do not see it", async () => {
      const created = await post("/v1/homework", { grade: "GRADE_9", courseId, subject: "Maths", title: "Ex 4.2", details: "Q1 to Q5", dueOn: addDays(todayIst(), 2) });
      expect(created.status).toBe(201);
      homeworkId = created.body.id;
      const sub = await db().homeworkSubmission.create({ data: { homeworkId, studentId: asha, text: "Done", status: "SUBMITTED" } });
      submissionId = sub.id;

      const mine = await get("/v1/homework/submissions?state=to-review");
      expect(mine.status).toBe(200);
      expect(mine.body.rows).toEqual([
        expect.objectContaining({ submissionId, homeworkId, studentName: "Asha Devi", status: "SUBMITTED", text: "Done", classLabel: expect.any(String) }),
      ]);
      expect((await get("/v1/homework/submissions?state=to-review", otherToken)).body.rows).toEqual([]);
    });

    it("feedback moves the submission to reviewed", async () => {
      const res = await post(`/v1/homework/submissions/${submissionId}/review`, { status: "CHECKED", feedback: "Well done." });
      expect(res.status).toBe(200);
      expect((await get("/v1/homework/submissions?state=to-review")).body.rows).toEqual([]);
      const reviewed = await get("/v1/homework/submissions?state=reviewed");
      expect(reviewed.body.rows).toEqual([expect.objectContaining({ submissionId, status: "CHECKED", feedback: "Well done." })]);
    });
  });

  describe("marks", () => {
    let testId = "";

    it("creates a test for the class and enters marks for the teacher's student", async () => {
      const created = await post("/v1/tests", { grade: "GRADE_9", courseId, subject: "Maths", name: "Unit Test 1", maxMarks: 50 });
      expect(created.status).toBe(201);
      testId = created.body.id;
      const saved = await put(`/v1/tests/${testId}/marks`, { entries: [{ studentId: asha, score: 42 }] });
      expect(saved.status).toBe(200);
      expect(saved.body).toEqual({ saved: 1 });
      const sheet = await get(`/v1/tests/${testId}`);
      expect(sheet.body.rows.find((r: { studentId: string }) => r.studentId === asha)).toMatchObject({ score: 42 });
    });

    it("refuses a student who is not the teacher's, and a score above the maximum", async () => {
      expect((await put(`/v1/tests/${testId}/marks`, { entries: [{ studentId: chitra, score: 30 }] })).status).toBe(403);
      expect((await put(`/v1/tests/${testId}/marks`, { entries: [{ studentId: asha, score: 51 }] })).status).toBe(400);
    });

    it("another teacher cannot enter marks for this class", async () => {
      expect((await put(`/v1/tests/${testId}/marks`, { entries: [{ studentId: asha, score: 10 }] }, otherToken)).status).toBe(403);
    });
  });

  describe("question papers", () => {
    it("uploads a paper for the class (no session), and lists it awaiting approval", async () => {
      const fileId = await upload(token, "QUESTION_PAPER", "unit-test-1.pdf");
      const res = await post("/v1/question-papers", { title: "Unit Test 1", grade: "GRADE_9", courseId, subject: "Maths", fileId });
      expect(res.status).toBe(201);
      const list = await get("/v1/question-papers?status=AWAITING");
      expect(list.body.rows).toEqual([expect.objectContaining({ id: res.body.id, status: "AWAITING" })]);
      expect(list.body.rows[0]).not.toHaveProperty("session");
    });

    it("refuses a session: papers are per class, not per session", async () => {
      const fileId = await upload(token, "QUESTION_PAPER", "day.pdf");
      expect((await post("/v1/question-papers", { title: "Morning", grade: "GRADE_9", courseId, subject: "Maths", fileId, session: "MORNING" })).status).toBe(400);
    });
  });

  describe("assignments", () => {
    it("shares an assignment with instructions and a due date, and lists them", async () => {
      const fileId = await upload(token, "ASSIGNMENT", "polynomials.pdf");
      const dueOn = addDays(todayIst(), 3);
      const res = await post("/v1/assignments", { title: "Polynomials", grade: "GRADE_10", courseId, subject: "Maths", fileId, instructions: "Solve the worksheet.", dueOn });
      expect(res.status).toBe(201);
      const list = await get("/v1/assignments");
      expect(list.body.rows).toEqual([expect.objectContaining({ id: res.body.id, instructions: "Solve the worksheet.", dueOn })]);
    });

    it("refuses a due date that has already passed, and a grade without assignments", async () => {
      const fileId = await upload(token, "ASSIGNMENT", "late.pdf");
      expect((await post("/v1/assignments", { title: "Late", grade: "GRADE_10", courseId, subject: "Maths", fileId, dueOn: addDays(todayIst(), -1) })).status).toBe(400);
      expect((await post("/v1/assignments", { title: "Too young", grade: "GRADE_8", courseId, subject: "Maths", fileId, dueOn: addDays(todayIst(), 2) })).status).toBe(400);
    });
  });

  describe("parents' leave for the teacher's students", () => {
    beforeAll(async () => {
      const today = todayIst();
      await db().leaveRequest.create({ data: { kind: "STUDENT", studentId: asha, fromDate: new Date(`${today}T00:00:00Z`), toDate: new Date(`${addDays(today, 1)}T00:00:00Z`), sessions: [], reason: "Fever", status: "PENDING" } });
      await db().leaveRequest.create({ data: { kind: "STUDENT", studentId: chitra, fromDate: new Date(`${addDays(today, 5)}T00:00:00Z`), toDate: new Date(`${addDays(today, 5)}T00:00:00Z`), sessions: ["MORNING"], reason: "Trip", status: "APPROVED" } });
    });

    it("lists only the teacher's students, with the office decision", async () => {
      const all = await get("/v1/leave/students");
      expect(all.status).toBe(200);
      expect(all.body.rows).toEqual([expect.objectContaining({ studentName: "Asha Devi", reason: "Fever", status: "PENDING" })]);
      expect((await get("/v1/leave/students", otherToken)).body.rows).toEqual([]);
    });

    it("filters to today and to upcoming", async () => {
      expect((await get("/v1/leave/students?filter=today")).body.rows).toHaveLength(1);
      expect((await get("/v1/leave/students?filter=upcoming")).body.rows).toHaveLength(0);
    });
  });

  describe("notification inbox", () => {
    beforeAll(async () => {
      await db().notification.create({ data: { recipientType: "USER", userId: teacherId, category: "CLASSES", title: "Older", body: "Old note", createdAt: new Date("2026-12-01T05:00:00Z") } });
      await db().notification.create({ data: { recipientType: "USER", userId: teacherId, category: "HOMEWORK", title: "Newer", body: "New note", createdAt: new Date("2026-12-10T05:00:00Z") } });
    });

    it("returns a flat, newest-first list for a date range", async () => {
      const res = await get("/v1/notifications?from=2026-12-01&to=2026-12-05");
      expect(res.status).toBe(200);
      expect(res.body.items.map((n: { title: string }) => n.title)).toEqual(["Older"]);
      const wide = await get("/v1/notifications?from=2026-12-01&to=2026-12-31");
      expect(wide.body.items.map((n: { title: string }) => n.title)).toEqual(["Newer", "Older"]);
    });
  });
});
