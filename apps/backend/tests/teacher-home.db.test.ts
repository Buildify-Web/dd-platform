import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { db, disconnectDb } from "../src/lib/db";
import { hashPassword } from "../src/lib/crypto";
import { resetAllLimits } from "../src/modules/auth/limits";
import { TEST_INTERNAL_KEY, useTestEnv } from "./helpers";

/**
 * Teacher home data (Phase 2): the profile with the teacher's class groups, and the weekly timetable
 * the home screen takes today's classes from. Runs only when TEST_DATABASE_URL is set (tables are wiped):
 *   TEST_DATABASE_URL=postgresql://…/dd_auth_test pnpm --filter @dd/backend test
 */
const enabled = !!process.env.TEST_DATABASE_URL;
const PASSWORD = "TeacherHome1";

describe.skipIf(!enabled)("teacher home data (database)", () => {
  let app: ReturnType<typeof createApp>;
  let token = "";
  let otherToken = "";
  let assignmentId = "";

  const get = (path: string, t: string) =>
    request(app).get(path).set("x-internal-key", TEST_INTERNAL_KEY).set("x-client-ip", "203.0.113.40").set("Authorization", `Bearer ${t}`);

  async function signIn(email: string) {
    const res = await request(app)
      .post("/v1/auth/login")
      .set("x-internal-key", TEST_INTERNAL_KEY)
      .set("x-client-ip", "203.0.113.40")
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
      `TRUNCATE "TimetableSlot", "TeachingAssignment", "StudentSubject", "Enrolment", "Course", "Student", "Session", "AuthToken", "PasswordHistory", "AuthEvent", "User" CASCADE`,
    );
    const passwordHash = await hashPassword(PASSWORD);
    const teacher = await db().user.create({ data: { email: "home.teacher@example.test", name: "Home Teacher", role: "STAFF", status: "ACTIVE", passwordHash } });
    await db().user.create({ data: { email: "home.other@example.test", name: "Other Teacher", role: "STAFF", status: "ACTIVE", passwordHash } });

    const course = await db().course.create({
      data: { name: "Mathematics", category: "SUBJECT", grades: ["GRADE_9"], monthlyFee: 2400, subjects: ["Maths"], gradeSubjects: { GRADE_9: ["Maths"] } },
    });
    const assignment = await db().teachingAssignment.create({
      data: {
        staffId: teacher.id,
        grade: "GRADE_9",
        courseId: course.id,
        subject: "Maths",
        slots: {
          create: [
            { day: 1, startTime: "10:00", endTime: "11:00", room: "Room 2" },
            { day: 3, startTime: "16:30", endTime: "17:30", room: null },
          ],
        },
      },
    });
    assignmentId = assignment.id;

    // Two online students and one offline: the class is Online.
    const a = await db().student.create({ data: { code: "DD-H001", name: "Asha Devi", grade: "GRADE_9", mobile: "9000000201", sessionType: "ONLINE" } });
    const b = await db().student.create({ data: { code: "DD-H002", name: "Bala Kumar", grade: "GRADE_9", mobile: "9000000202", sessionType: "ONLINE" } });
    const c = await db().student.create({ data: { code: "DD-H003", name: "Chitra Rao", grade: "GRADE_9", mobile: "9000000203", sessionType: "OFFLINE" } });
    for (const s of [a, b, c]) {
      await db().studentSubject.create({ data: { studentId: s.id, subject: "Maths", staffId: teacher.id } });
    }

    token = await signIn("home.teacher@example.test");
    otherToken = await signIn("home.other@example.test");
  });

  afterAll(async () => {
    await disconnectDb();
  });

  it("the profile lists the teacher's class groups with their student counts", async () => {
    const res = await get("/v1/profile", token);
    expect(res.status).toBe(200);
    expect(res.body.profile.name).toBe("Home Teacher");
    expect(res.body.profile.groups).toEqual([expect.objectContaining({ grade: "GRADE_9", courseName: "Maths", studentCount: 3 })]);
  });

  it("a teacher with no classes gets an empty group list", async () => {
    const res = await get("/v1/profile", otherToken);
    expect(res.status).toBe(200);
    expect(res.body.profile.groups).toEqual([]);
  });

  it("the timetable lists each time block with its grade, room and the class's session type", async () => {
    const res = await get("/v1/me/timetable", token);
    expect(res.status).toBe(200);
    expect(typeof res.body.today).toBe("number");
    expect(res.body.slots).toHaveLength(2);
    const monday = res.body.slots.find((s: { day: number }) => s.day === 1);
    expect(monday).toMatchObject({
      startTime: "10:00",
      endTime: "11:00",
      room: "Room 2",
      grade: "GRADE_9",
      sessionType: "ONLINE",
      title: "Maths",
      studentCount: 3,
    });
    expect(res.body.slots.find((s: { day: number }) => s.day === 3).room).toBeNull();
  });

  it("the timetable is refused without a session", async () => {
    const none = await request(app).get("/v1/me/timetable").set("x-internal-key", TEST_INTERNAL_KEY);
    expect(none.status).toBe(401);
    expect(assignmentId).toBeTruthy();
  });
});
