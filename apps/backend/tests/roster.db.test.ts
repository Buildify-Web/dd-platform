import { monthKey } from "@dd/shared/domain";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { createSession } from "../src/modules/auth/sessions";
import { importRoster } from "../src/modules/roster/import";
import { parseRoster } from "../src/modules/roster/parse";
import { db, disconnectDb } from "../src/lib/db";
import { ensureRecord } from "../src/services/fees";
import { useTestEnv } from "./helpers";

/**
 * Roster import, fees, tutor access and the subject editor, against a real migrated database.
 * Runs only when TEST_DATABASE_URL is set. It wipes the portal tables first, so use a throwaway
 * database. The students here are invented; the real spreadsheet is never used by tests.
 *   TEST_DATABASE_URL=postgresql://…/dd_test pnpm --filter @dd/backend test
 */
const enabled = !!process.env.TEST_DATABASE_URL;
const ctx = { ip: "10.0.0.9", userAgent: "vitest", internal: true };

const header = ["", "S.No.", "Students Name", "Standard", "Board", "Class Type", "Teaching Mode", "Parents Name", "Communication Number", "English", "Assigned Teacher", "Tamil", "Assigned Teacher", "Maths", "Assigned Teacher", "Science", "Assigned Teacher", "Olmpiad & Spell Bee", "Assigned Teacher"];
const subjectRow = ["", "", "", "", "", "", "", "", "", "English", "Assigned Teacher", "Tamil", "Assigned Teacher", "Maths", "Assigned Teacher", "Science", "Assigned Teacher", "Olmpiad & Spell Bee", "Assigned Teacher"];
const sheet = {
  name: "Stud_Details (Test)",
  rows: [
    ["Students List"],
    header,
    subjectRow,
    // Pre-KG to Grade 5 group, tuition plus olympiad. Alpha teaches English and Tamil.
    ["", "1", "Test Child One", "LKG", "CBSE", "Group", "Offline", "Parent One", "9000000001", "Yes", "Alpha", "Yes", "Alpha", "", "", "", "", "Yes", "Beta"],
    // Grade 10 CBSE, per subject: three subjects at ₹1,000 each.
    ["", "2", "Test Child Two", "10", "CBSE", "Group", "Offline", "", "9000000002", "Yes", "Gamma", "", "", "Yes", "Gamma", "Yes", "Delta", "", ""],
    // One-to-one, Grade 9 IB (any board), two subjects at ₹500 an hour each.
    ["", "3", "Test Child Three", "9", "IB", "1to1", "Offline", "", "+31600000003", "Yes", "Gamma", "", "", "Yes", "Delta", "", "", "", ""],
    // NIOS isn't in the price list: priced as CBSE and reported for the client to confirm.
    ["", "4", "Test Child Four", "4", "NIOS", "Group", "Offline", "", "9000000004", "Yes", "Alpha", "", "", "", "", "", "", "", ""],
  ],
};

describe.skipIf(!enabled)("roster import, fees and tutor access (database)", () => {
  let app: ReturnType<typeof createApp>;
  let adminToken = "";
  let staffToken = "";
  let child1 = "";
  let child2 = "";
  let child3 = "";
  let child4 = "";
  let alpha = "";
  let gamma = "";
  let staffUserId = "";

  beforeAll(async () => {
    useTestEnv();
    app = createApp();
    // Wipe the portal tables (the test database is throwaway). Static statement, no input.
    await db().$executeRawUnsafe(
      'TRUNCATE "Student", "Course", "StudentSubject", "Enrolment", "FeeRecord", "FeeCharge", "FeeEvent", "AuditLog", "Session", "User", "Counter", "AuthEvent" CASCADE',
    );
    const admin = await db().user.create({ data: { email: "roster-admin@example.test", name: "Roster Admin", role: "ADMIN", status: "ACTIVE", isMainAdmin: true } });
    const staff = await db().user.create({ data: { email: "roster-staff@example.test", name: "Roster Staff", role: "STAFF", status: "ACTIVE" } });
    staffUserId = staff.id;
    adminToken = (await createSession(admin, "ADMIN", false, ctx)).token;
    staffToken = (await createSession(staff, "STAFF", false, ctx)).token;
  });

  afterAll(async () => {
    await disconnectDb();
  });

  it("imports the roster: students, subjects, tutors and course enrolments", async () => {
    const parsed = parseRoster([sheet]);
    expect(parsed.rows).toHaveLength(4);
    const report = await importRoster(parsed, { apply: true });

    expect(report.students.imported).toBe(4);
    expect(report.students.failed).toEqual([]);
    expect(report.courses.created).toBe(23);
    expect(report.tutors.created).toBe(4); // Alpha, Beta, Gamma, Delta
    expect(report.issues.some((i) => i.message.includes("Priced as CBSE"))).toBe(true);

    const byName = async (name: string) => (await db().student.findFirst({ where: { name } }))!.id;
    child1 = await byName("Test Child One");
    child2 = await byName("Test Child Two");
    child3 = await byName("Test Child Three");
    child4 = await byName("Test Child Four");
    alpha = (await db().user.findFirstOrThrow({ where: { name: "Alpha", role: "STAFF" } })).id;
    gamma = (await db().user.findFirstOrThrow({ where: { name: "Gamma", role: "STAFF" } })).id;

    expect((await db().student.findUniqueOrThrow({ where: { id: child3 } })).sessionType).toBe("ONLINE");
    expect((await db().student.findUniqueOrThrow({ where: { id: child4 } })).board).toBe("NIOS");
    // NIOS is priced as CBSE: Grade 4 tuition, flat.
    const c4 = await db().enrolment.findMany({ where: { studentId: child4 }, include: { course: { select: { sourceKey: true } } } });
    expect(c4.map((e) => e.course.sourceKey)).toEqual(["PL-06"]);
  });

  it("running the import again changes nothing", async () => {
    const before = await db().student.count();
    const report = await importRoster(parseRoster([sheet]), { apply: true });
    expect(report.students.alreadyImported).toBe(4);
    expect(report.students.imported).toBe(0);
    expect(report.courses.existing).toBe(23);
    expect(await db().student.count()).toBe(before);
  });

  it("bills per subject where the course is per subject, and a flat fee otherwise", async () => {
    const month = monthKey();
    // Pre-KG to Grade 5 olympiad ₹2,300 + LKG to Grade 1 tuition ₹500 (flat).
    expect((await ensureRecord(child1, month)).totalDue).toBe(2800);
    // Grade 10 CBSE: three subjects × ₹1,000.
    expect((await ensureRecord(child2, month)).totalDue).toBe(3000);
    // One-to-one: no hours on the sheet, so nothing is billed until the admin registers them.
    const oneToOne = await ensureRecord(child3, month);
    expect(oneToOne.totalDue).toBe(0);
    expect((await db().feeCharge.findFirstOrThrow({ where: { recordId: oneToOne.id, type: "COURSE" } })).detail).toBe("No hours registered yet");
    const charge = await db().feeCharge.findFirstOrThrow({ where: { record: { studentId: child2, month } } });
    expect(charge.detail).toBe("3 subjects × ₹1,000 · English, Maths, Science");
  });

  it("serves the public course catalogue without a login", async () => {
    const res = await request(app).get("/v1/public/courses");
    expect(res.status).toBe(200);
    expect(res.body.rows).toHaveLength(23);
    const perSubject = res.body.rows.find((r: { name: string }) => r.name === "Grade 10 · CBSE subjects");
    expect(perSubject).toMatchObject({ pricing: "PER_SUBJECT", monthlyFee: 1000, boards: ["CBSE"], learningMode: "GROUP" });
  });

  it("lists teachers with their roster students, and blocks non-admins", async () => {
    const res = await request(app).get("/v1/staff").set("authorization", `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    const row = res.body.rows.find((r: { name: string }) => r.name === "Gamma");
    expect(row.students).toBe(2); // Child Two and Child Three
    expect(row.hasLogin).toBe(false);
    expect(row.status).toBe("NO_LOGIN");
    expect(row.courses).toEqual(expect.arrayContaining(["English", "Maths"]));

    const denied = await request(app).get("/v1/staff").set("authorization", `Bearer ${staffToken}`);
    expect(denied.status).toBe(403);
  });

  it("gives a teacher a login, and that login sees only the students that teacher teaches", async () => {
    const admin = { authorization: `Bearer ${adminToken}` };
    const give = await request(app).post(`/v1/staff/${alpha}/login`).set(admin).send({ email: "alpha.teacher@example.test" });
    expect(give.status).toBe(200);
    const after = await db().user.findUniqueOrThrow({ where: { id: alpha } });
    expect(after).toMatchObject({ email: "alpha.teacher@example.test", status: "INVITED" });

    // A second login for the same teacher is refused.
    expect((await request(app).post(`/v1/staff/${alpha}/login`).set(admin).send({ email: "other@example.test" })).status).toBe(409);

    // Test shortcut: activate the login so a session can be opened for it.
    await db().user.update({ where: { id: alpha }, data: { status: "ACTIVE" } });
    staffToken = (await createSession(after, "STAFF", false, ctx)).token;

    const mine = await request(app).get("/v1/students/mine").set("authorization", `Bearer ${staffToken}`);
    expect(mine.status).toBe(200);
    // Subjects with a timetable class are listed under that class; each group still holds only this teacher's students.
    const seen = mine.body.classes.flatMap((c: { students: { name: string }[] }) => c.students.map((s) => s.name));
    expect(seen).toEqual(expect.arrayContaining(["Test Child One", "Test Child Four"]));
    expect(seen).not.toContain("Test Child Two");

    expect((await request(app).get(`/v1/students/${child1}`).set("authorization", `Bearer ${staffToken}`)).status).toBe(200);
    // Child Two is taught by Gamma and Delta, not Alpha, so Alpha's login can't open it.
    expect((await request(app).get(`/v1/students/${child2}`).set("authorization", `Bearer ${staffToken}`)).status).toBe(403);
  });

  it("edits a student's subjects and tutors, and refuses duplicates and unknown tutors", async () => {
    const ok = await request(app)
      .put(`/v1/students/${child1}/subjects`)
      .set("authorization", `Bearer ${adminToken}`)
      .send({ subjects: [{ subject: "English", staffId: gamma }, { subject: "Tamil", staffId: null }] });
    expect(ok.status).toBe(200);
    const rows = await db().studentSubject.findMany({ where: { studentId: child1 }, orderBy: { subject: "asc" } });
    expect(rows.map((r) => [r.subject, r.staffId])).toEqual([
      ["English", gamma],
      ["Tamil", null],
    ]);

    const dupe = await request(app)
      .put(`/v1/students/${child1}/subjects`)
      .set("authorization", `Bearer ${adminToken}`)
      .send({ subjects: [{ subject: "Maths", staffId: null }, { subject: "Maths", staffId: null }] });
    expect(dupe.status).toBe(400);

    const unknown = await request(app)
      .put(`/v1/students/${child1}/subjects`)
      .set("authorization", `Bearer ${adminToken}`)
      .send({ subjects: [{ subject: "Maths", staffId: "00000000-0000-7000-8000-000000000000" }] });
    expect(unknown.status).toBe(400);
  });

  it("bills one-to-one courses by the hours registered per subject", async () => {
    const delta = (await db().user.findFirstOrThrow({ where: { name: "Delta", role: "STAFF" } })).id;
    // Science 6 hours with Gamma, Maths 4 hours with Delta: 10 hours × ₹500. (Grade 9 offers Maths, Science, Physics, Chemistry, Biology.)
    const res = await request(app)
      .put(`/v1/students/${child3}/subjects`)
      .set("authorization", `Bearer ${adminToken}`)
      .send({ subjects: [{ subject: "Science", staffId: gamma, hoursPerMonth: 6 }, { subject: "Maths", staffId: delta, hoursPerMonth: 4 }] });
    expect(res.status).toBe(200);
    const enrol = await db().enrolment.findFirstOrThrow({ where: { studentId: child3, endedAt: null } });
    expect(enrol.units).toBe(10);
    const record = await db().feeRecord.findUniqueOrThrow({ where: { studentId_month: { studentId: child3, month: monthKey() } } });
    expect(record.totalDue).toBe(5000);
    expect((await db().feeCharge.findFirstOrThrow({ where: { recordId: record.id, type: "COURSE" } })).detail).toBe("10 hours × ₹500 · Science, Maths");

    const bad = await request(app)
      .put(`/v1/students/${child3}/subjects`)
      .set("authorization", `Bearer ${adminToken}`)
      .send({ subjects: [{ subject: "Science", staffId: gamma, hoursPerMonth: 2.5 }] });
    expect(bad.status).toBe(400);
  });

  it("re-bills a per-subject course when a subject is removed, this month included", async () => {
    // Child Two took three subjects (₹3,000). Remove Science: two subjects, ₹2,000 from now on.
    const res = await request(app)
      .put(`/v1/students/${child2}/subjects`)
      .set("authorization", `Bearer ${adminToken}`)
      .send({ subjects: [{ subject: "English", staffId: gamma }, { subject: "Maths", staffId: gamma }] });
    expect(res.status).toBe(200);
    const enrol = await db().enrolment.findFirstOrThrow({ where: { studentId: child2, endedAt: null } });
    expect(enrol.units).toBe(2);
    const record = await db().feeRecord.findUniqueOrThrow({ where: { studentId_month: { studentId: child2, month: monthKey() } } });
    expect(record.totalDue).toBe(2000);
    const charge = await db().feeCharge.findFirstOrThrow({ where: { recordId: record.id, type: "COURSE" } });
    expect(charge.detail).toBe("2 subjects × ₹1,000 · English, Maths");
  });

  it("saves the board from the student form and rejects an unknown board", async () => {
    const ok = await request(app).patch(`/v1/students/${child2}`).set("authorization", `Bearer ${adminToken}`).send({ board: "STATE_BOARD" });
    expect(ok.status).toBe(200);
    expect((await db().student.findUniqueOrThrow({ where: { id: child2 } })).board).toBe("STATE_BOARD");
    const bad = await request(app).patch(`/v1/students/${child2}`).set("authorization", `Bearer ${adminToken}`).send({ board: "Matric" });
    expect(bad.status).toBe(400);
  });

  it("editing only the fee of a course keeps its pricing, boards and learning mode", async () => {
    const course = await db().course.findUniqueOrThrow({ where: { sourceKey: "PL-19" } });
    const res = await request(app).patch(`/v1/courses/${course.id}`).set("authorization", `Bearer ${adminToken}`).send({ monthlyFee: 1300 });
    expect(res.status).toBe(200);
    const after = await db().course.findUniqueOrThrow({ where: { id: course.id } });
    expect(after).toMatchObject({ monthlyFee: 1300, pricing: "PER_SUBJECT", boards: ["CBSE"], learningMode: "GROUP", published: true, isMandatory: false });
  });

  it("admin adds a student directly, with courses enrolled and this month's fee", async () => {
    const auth = { authorization: `Bearer ${adminToken}` };
    const before = await request(app).get("/v1/students").set(auth);
    // Roster students joined before the system, so none count as new yet.
    expect(before.body.stats.newThisMonth).toBe(0);

    const res = await request(app).post("/v1/students").set(auth).send({
      name: "New Walkin", grade: "GRADE_4", board: "CBSE", learningMode: "GROUP", sessionType: "OFFLINE",
      fatherName: "Father Walkin", mobile: "9000000777", courseIds: [(await db().course.findUniqueOrThrow({ where: { sourceKey: "PL-06" } })).id],
    });
    expect(res.status).toBe(201);
    expect(res.body.code).toMatch(/^DD-\d{4}$/);
    const enrol = await db().enrolment.findFirstOrThrow({ where: { studentId: res.body.id } });
    expect(enrol.units).toBe(1);
    expect((await db().feeRecord.findUniqueOrThrow({ where: { studentId_month: { studentId: res.body.id, month: monthKey() } } })).totalDue).toBe(1200);

    const after = await request(app).get("/v1/students").set(auth);
    expect(after.body.stats.newThisMonth).toBe(1);

    // Same name and mobile again is refused.
    const dupe = await request(app).post("/v1/students").set(auth).send({ name: "New Walkin", grade: "GRADE_4", board: "CBSE", learningMode: "GROUP", sessionType: "OFFLINE", mobile: "9000000777" });
    expect(dupe.status).toBe(409);
  });

  it("refuses a course that isn't offered for the student's grade or board", async () => {
    const auth = { authorization: `Bearer ${adminToken}` };
    const pl06 = (await db().course.findUniqueOrThrow({ where: { sourceKey: "PL-06" } })).id; // Grade 4 only
    const wrongGrade = await request(app).post("/v1/students").set(auth).send({ name: "Wrong Grade", grade: "GRADE_9", board: "CBSE", learningMode: "GROUP", sessionType: "OFFLINE", mobile: "9000000778", courseIds: [pl06] });
    expect(wrongGrade.status).toBe(400);
    const wrongBoard = await request(app).post("/v1/students").set(auth).send({ name: "Wrong Board", grade: "GRADE_4", board: "IB", learningMode: "GROUP", sessionType: "OFFLINE", mobile: "9000000779", courseIds: [pl06] });
    expect(wrongBoard.status).toBe(400);
    const staffTry = await request(app).post("/v1/students").set("authorization", `Bearer ${staffToken}`).send({});
    expect(staffTry.status).toBe(403);
  });
});
