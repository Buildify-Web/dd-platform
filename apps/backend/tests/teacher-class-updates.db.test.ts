import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { db, disconnectDb } from "../src/lib/db";
import { hashPassword } from "../src/lib/crypto";
import { resetAllLimits } from "../src/modules/auth/limits";
import { TEST_INTERNAL_KEY, useTestEnv } from "./helpers";

/**
 * Teacher class updates: the profile's class groups carry the course id and subject, a teacher posts
 * one class-wide update per class per day (posting again the same day replaces it), a student update is
 * kept separately, there is no session, and a class or student that is not theirs is refused. Runs only
 * when TEST_DATABASE_URL is set (tables are wiped):
 *   TEST_DATABASE_URL=postgresql://…/dd_auth_test pnpm --filter @dd/backend test
 */
const enabled = !!process.env.TEST_DATABASE_URL;
const PASSWORD = "ClassUpdateTeacher1";

describe.skipIf(!enabled)("teacher class updates (database)", () => {
  let app: ReturnType<typeof createApp>;
  let token = "";
  let otherToken = "";
  let courseId = "";
  let asha = "";
  let chitra = "";

  const auth = (req: request.Test, t: string) => req.set("x-internal-key", TEST_INTERNAL_KEY).set("x-client-ip", "203.0.113.60").set("Authorization", `Bearer ${t}`);
  const get = (path: string, t: string) => auth(request(app).get(path), t);
  const post = (body: object, t = token) => auth(request(app).post("/v1/class-updates"), t).send(body);

  async function signIn(email: string) {
    const res = await request(app)
      .post("/v1/auth/login")
      .set("x-internal-key", TEST_INTERNAL_KEY)
      .set("x-client-ip", "203.0.113.60")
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
      `TRUNCATE "ClassUpdate", "Notification", "AttendanceRecord", "TimetableSlot", "TeachingAssignment", "StudentSubject", "Enrolment", "Course", "Student", "Session", "AuthToken", "PasswordHistory", "AuthEvent", "User" CASCADE`,
    );
    const passwordHash = await hashPassword(PASSWORD);
    const teacher = await db().user.create({ data: { email: "cu.teacher@example.test", name: "Cu Teacher", role: "STAFF", status: "ACTIVE", passwordHash } });
    await db().user.create({ data: { email: "cu.other@example.test", name: "Other Teacher", role: "STAFF", status: "ACTIVE", passwordHash } });

    const course = await db().course.create({
      data: { name: "Mathematics", category: "SUBJECT", grades: ["GRADE_9", "GRADE_3"], monthlyFee: 2400, subjects: ["Maths"], gradeSubjects: { GRADE_9: ["Maths"], GRADE_3: ["Maths"] } },
    });
    courseId = course.id;

    const a = await db().student.create({ data: { code: "DD-C001", name: "Asha Devi", grade: "GRADE_9", mobile: "9000000401" } });
    const c = await db().student.create({ data: { code: "DD-C002", name: "Chitra Rao", grade: "GRADE_9", mobile: "9000000402" } });
    asha = a.id;
    chitra = c.id;
    // Asha is named to this teacher; Chitra is not. Both are enrolled in the course.
    await db().studentSubject.create({ data: { studentId: a.id, subject: "Maths", staffId: teacher.id } });
    for (const s of [a, c]) {
      await db().enrolment.create({ data: { studentId: s.id, courseId: course.id } });
    }

    token = await signIn("cu.teacher@example.test");
    otherToken = await signIn("cu.other@example.test");
  });

  afterAll(async () => {
    await disconnectDb();
  });

  it("the profile's class groups carry the course id and subject the form needs", async () => {
    const res = await get("/v1/profile", token);
    expect(res.status).toBe(200);
    expect(res.body.profile.groups).toEqual([
      expect.objectContaining({ grade: "GRADE_9", courseId, subject: "Maths", courseName: "Maths", studentCount: 1 }),
    ]);
  });

  it("posts a whole-class update for the teacher's class, keeping the homework status", async () => {
    const res = await post({ grade: "GRADE_9", courseId, subject: "Maths", homeworkStatus: "GIVEN", text: "Chapter 4 completed." });
    expect(res.status).toBe(201);
    const row = await db().classUpdate.findUnique({ where: { id: res.body.id } });
    expect(row).toMatchObject({ grade: "GRADE_9", homeworkStatus: "GIVEN", studentId: null, text: "Chapter 4 completed." });
  });

  it("posting again for the same class on the same day replaces the class-wide update", async () => {
    const res = await post({ grade: "GRADE_9", courseId, subject: "Maths", homeworkStatus: "CHECKED", text: "Chapter 4 and the revision sheet." });
    expect(res.status).toBe(201);
    expect(res.body.id).toBeTruthy();
    const classWide = await db().classUpdate.findMany({ where: { grade: "GRADE_9", courseId, subject: "Maths", studentId: null } });
    expect(classWide).toHaveLength(1);
    expect(classWide[0]).toMatchObject({ homeworkStatus: "CHECKED", text: "Chapter 4 and the revision sheet." });
  });

  it("a student update is kept for that student only, alongside the class-wide one", async () => {
    const res = await post({ grade: "GRADE_9", courseId, subject: "Maths", homeworkStatus: "NONE", studentId: asha, text: "Asha, practise the worksheet." });
    expect(res.status).toBe(201);
    const row = await db().classUpdate.findUnique({ where: { id: res.body.id } });
    expect(row).toMatchObject({ studentId: asha, homeworkStatus: "NONE" });
    expect(await db().classUpdate.count({ where: { grade: "GRADE_9", courseId, subject: "Maths", studentId: null } })).toBe(1);
  });

  it("refuses a session: updates are one per class per day, with no session", async () => {
    expect((await post({ grade: "GRADE_9", courseId, subject: "Maths", session: "MORNING", text: "Morning." })).status).toBe(400);
    expect((await post({ grade: "GRADE_9", courseId, subject: "Maths", session: "DAY", text: "Whole day." })).status).toBe(400);
  });

  it("refuses a class that is not the teacher's, and a student who is not theirs", async () => {
    expect((await post({ grade: "GRADE_9", courseId, subject: "Maths", text: "Hello." }, otherToken)).status).toBe(403);
    expect((await post({ grade: "GRADE_9", courseId, subject: "Maths", studentId: chitra, text: "Hello." })).status).toBe(403);
  });

  it("requires text, and refuses text over 500 characters", async () => {
    expect((await post({ grade: "GRADE_9", courseId, subject: "Maths", text: "   " })).status).toBe(400);
    expect((await post({ grade: "GRADE_9", courseId, subject: "Maths", text: "x".repeat(501) })).status).toBe(400);
  });

  it("lists only the teacher's own updates, with the homework status and no session", async () => {
    const mine = await get("/v1/class-updates", token);
    expect(mine.status).toBe(200);
    expect(mine.body.total).toBe(2);
    expect(mine.body.rows.every((r: object) => !("session" in r))).toBe(true);
    expect(mine.body.rows.map((r: { homeworkStatus: string }) => r.homeworkStatus).sort()).toEqual(["CHECKED", "NONE"]);

    const theirs = await get("/v1/class-updates", otherToken);
    expect(theirs.body.total).toBe(0);
  });

  it("refuses without a sign-in", async () => {
    const res = await request(app)
      .post("/v1/class-updates")
      .set("x-internal-key", TEST_INTERNAL_KEY)
      .set("x-client-ip", "203.0.113.60")
      .send({ grade: "GRADE_9", courseId, subject: "Maths", text: "No sign-in." });
    expect(res.status).toBe(401);
  });
});
