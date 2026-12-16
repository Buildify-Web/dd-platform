import os from "node:os";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { addDays, dbDate, todayIst } from "../src/lib/dates";
import { db, disconnectDb } from "../src/lib/db";
import { hashPassword } from "../src/lib/crypto";
import { resetAllLimits } from "../src/modules/auth/limits";
import { ensureRecord } from "../src/services/fees";
import { monthKey } from "@dd/shared/domain";
import { TEST_INTERNAL_KEY, useTestEnv } from "./helpers";

/**
 * Phase 5: parent write routes. Covers access (other parents' children are 404, staff are refused),
 * the homework edit lock, the drop window, the payment limit, leave and course-change rules, the
 * "remind teacher" rule and its once-a-day limit, enquiry length, and the parent's photo uploads.
 * Runs only when TEST_DATABASE_URL is set (the tables are wiped):
 *   TEST_DATABASE_URL=postgresql://…/dd_auth_test pnpm --filter @dd/backend test -- parent-writes
 */
const enabled = !!process.env.TEST_DATABASE_URL;
const PASSWORD = "ParentPass1";
const day = (offset: number) => addDays(todayIst(), offset);
/** A PNG signature followed by filler: enough for the upload check, which reads the first bytes. */
const PNG = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(120)]);

describe.skipIf(!enabled)("parent write routes (database)", () => {
  let app: ReturnType<typeof createApp>;
  let parentToken = "";
  let otherToken = "";
  let staffToken = "";
  let staffId = "";
  let childA = "";
  let childB = "";
  let courseMaths = "";
  let courseTamil = "";
  let courseSocial = "";
  let courseUnpublished = "";
  let coursePhysics = "";
  let hwOpen = "";
  let hwChecked = "";
  let hwHidden = "";
  let hwOld = "";
  let hwNotEnrolled = "";
  let fileOwnPhoto = "";
  let fileOwnPdf = "";
  let fileOtherPhoto = "";
  let parentUserId = "";
  let tamilUpdate = "";
  let mathsUpdate = "";

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const post = (path: string, body: unknown, token = parentToken) =>
    request(app).post(path).set("x-internal-key", TEST_INTERNAL_KEY).set("x-client-ip", "203.0.113.41").set(auth(token)).send(body as object);

  async function signIn(email: string, portal: "parent" | "staff"): Promise<string> {
    const res = await request(app)
      .post("/v1/auth/login")
      .set("x-internal-key", TEST_INTERNAL_KEY)
      .set("x-client-ip", "203.0.113.41")
      .send({ email, password: PASSWORD, portal, rememberMe: true });
    expect(res.status).toBe(200);
    return res.body.token as string;
  }

  beforeAll(async () => {
    useTestEnv({ UPLOAD_DIR: path.join(os.tmpdir(), "dd-parent-writes-test") });
    app = createApp();
    resetAllLimits();
    // Static statement, no input. The test database is throwaway.
    await db().$executeRawUnsafe(
      `TRUNCATE "Notification", "FeeEvent", "FeeReminder", "Payment", "FeeCharge", "FeeRecord", "Mark", "Test", "HomeworkSubmission", "Homework", "ClassUpdate", "AttendanceRecord", "LeaveRequest", "TimetableSlot", "TeachingAssignment", "QuestionPaper", "Assignment", "AssignmentView", "EnrolmentChange", "CompetitionRegistration", "StoredFile", "StudentParent", "StudentSubject", "Enrolment", "Enquiry", "Course", "Student", "Session", "AuthToken", "PasswordHistory", "AuthEvent", "User" CASCADE`,
    );
    const passwordHash = await hashPassword(PASSWORD);
    const parent = await db().user.create({ data: { email: "writes.parent@example.test", name: "Ishani", role: "PARENT", status: "ACTIVE", passwordHash } });
    const other = await db().user.create({ data: { email: "writes.other@example.test", name: "Other", role: "PARENT", status: "ACTIVE", passwordHash } });
    const staff = await db().user.create({ data: { email: "writes.staff@example.test", name: "Lakshmi", role: "STAFF", status: "ACTIVE", passwordHash } });
    parentUserId = parent.id;
    staffId = staff.id;

    const maths = await db().course.create({ data: { name: "Mathematics", category: "SUBJECT", grades: ["GRADE_9"], monthlyFee: 2400, isMandatory: true, subjects: ["Maths"], gradeSubjects: { GRADE_9: ["Maths"] } } });
    const tamil = await db().course.create({ data: { name: "Tamil", category: "OTHER", grades: ["GRADE_9"], monthlyFee: 900, subjects: ["Tamil"], gradeSubjects: { GRADE_9: ["Tamil"] } } });
    const social = await db().course.create({ data: { name: "Social", category: "SUBJECT", grades: ["GRADE_9"], monthlyFee: 900, subjects: ["Social"], gradeSubjects: { GRADE_9: ["Social"] } } });
    const unpub = await db().course.create({ data: { name: "Robotics", category: "OTHER", grades: ["GRADE_9"], monthlyFee: 500, published: false, subjects: [], gradeSubjects: {} } });
    const physics = await db().course.create({ data: { name: "Physics", category: "SUBJECT", grades: ["GRADE_10"], monthlyFee: 1200, subjects: ["Physics"], gradeSubjects: { GRADE_10: ["Physics"] } } });
    courseMaths = maths.id;
    courseTamil = tamil.id;
    courseSocial = social.id;
    courseUnpublished = unpub.id;
    coursePhysics = physics.id;

    const a = await db().student.create({ data: { code: "DD-W101", name: "Child A", grade: "GRADE_9", mobile: "9000000701" } });
    const b = await db().student.create({ data: { code: "DD-W102", name: "Child B", grade: "GRADE_9", mobile: "9000000702" } });
    childA = a.id;
    childB = b.id;
    await db().studentParent.create({ data: { userId: parent.id, studentId: a.id } });
    await db().studentParent.create({ data: { userId: other.id, studentId: b.id } });
    // A is enrolled in Maths (mandatory) and Tamil, both started 30 days ago.
    await db().enrolment.create({ data: { studentId: a.id, courseId: maths.id, startedAt: new Date(`${day(-30)}T05:00:00Z`) } });
    await db().enrolment.create({ data: { studentId: a.id, courseId: tamil.id, startedAt: new Date(`${day(-30)}T05:00:00Z`) } });
    await db().enrolment.create({ data: { studentId: b.id, courseId: maths.id, startedAt: new Date(`${day(-30)}T05:00:00Z`) } });

    // Teaching: the staff member takes Tamil and Maths for Grade 9.
    await db().teachingAssignment.create({ data: { staffId: staff.id, grade: "GRADE_9", courseId: maths.id, subject: "Maths" } });
    await db().teachingAssignment.create({ data: { staffId: staff.id, grade: "GRADE_9", courseId: tamil.id, subject: "Tamil" } });

    // Homework: open (yesterday), checked, hidden by the cleanup job, 90 days old, and for a course A is not in.
    const open = await db().homework.create({ data: { grade: "GRADE_9", courseId: maths.id, subject: "Maths", title: "Ex 4.2", givenOn: dbDate(day(-1)), dueOn: dbDate(day(3)), createdById: staff.id } });
    const checked = await db().homework.create({ data: { grade: "GRADE_9", courseId: maths.id, subject: "Maths", title: "Ex 3.1", givenOn: dbDate(day(-3)), dueOn: dbDate(day(-1)), createdById: staff.id } });
    const hidden = await db().homework.create({ data: { grade: "GRADE_9", courseId: tamil.id, subject: "Tamil", title: "Essay", givenOn: dbDate(day(-2)), dueOn: dbDate(day(2)), createdById: staff.id } });
    const old = await db().homework.create({ data: { grade: "GRADE_9", courseId: maths.id, subject: "Maths", title: "Old", givenOn: dbDate(day(-90)), dueOn: dbDate(day(-85)), createdById: staff.id } });
    const notEnrolled = await db().homework.create({ data: { grade: "GRADE_9", courseId: social.id, subject: "Social", title: "Map work", givenOn: dbDate(day(-1)), dueOn: dbDate(day(3)), createdById: staff.id } });
    hwOpen = open.id;
    hwChecked = checked.id;
    hwHidden = hidden.id;
    hwOld = old.id;
    hwNotEnrolled = notEnrolled.id;
    await db().homeworkSubmission.create({ data: { homeworkId: checked.id, studentId: a.id, text: "Done", status: "CHECKED", checkedAt: new Date(), submittedAt: new Date(`${day(-2)}T06:00:00Z`) } });
    await db().homeworkSubmission.create({ data: { homeworkId: hidden.id, studentId: a.id, text: "Essay", status: "CHECKED", hiddenAt: new Date(), submittedAt: new Date(`${day(-40)}T06:00:00Z`) } });

    // Class updates: Maths yesterday (so no reminder yet); Tamil five days ago (so the reminder is open).
    const mu = await db().classUpdate.create({ data: { authorName: "Lakshmi", grade: "GRADE_9", courseId: maths.id, subject: "Maths", text: "Chapter 4", homeworkStatus: "GIVEN", date: dbDate(day(-1)), staffId: staff.id } });
    const tu = await db().classUpdate.create({ data: { authorName: "Lakshmi", grade: "GRADE_9", courseId: tamil.id, subject: "Tamil", text: "Poem", homeworkStatus: "NONE", date: dbDate(day(-5)), staffId: staff.id } });
    mathsUpdate = mu.id;
    tamilUpdate = tu.id;

    // Files: A's own photo, a PDF of A's own (not a photo), and a photo the other parent uploaded.
    const mkFile = (uploadedById: string, purpose: "HOMEWORK" | "PAYMENT_PROOF", name: string, mime: string, size: number) =>
      db().storedFile.create({ data: { purpose, originalName: name, mimeType: mime, size, storageKey: `t-${name}-${Math.random()}`, uploadedById } });
    fileOwnPhoto = (await mkFile(parent.id, "HOMEWORK", "sum.png", "image/png", 1000)).id;
    fileOwnPdf = (await mkFile(parent.id, "HOMEWORK", "sum.pdf", "application/pdf", 1000)).id;
    fileOtherPhoto = (await mkFile(other.id, "HOMEWORK", "other.png", "image/png", 1000)).id;

    parentToken = await signIn("writes.parent@example.test", "parent");
    otherToken = await signIn("writes.other@example.test", "parent");
    staffToken = await signIn("writes.staff@example.test", "staff");
  });

  afterAll(async () => {
    await disconnectDb();
  });

  describe("access", () => {
    it("a child not linked to the parent is 404 on every write route", async () => {
      const path = `/v1/parent/children/${childB}`;
      const res = await Promise.all([
        post(`${path}/homework/${hwOpen}/submission`, { text: "x" }),
        post(`${path}/leave`, { mode: "sessions", from: day(2), reason: "x" }),
        post(`${path}/course-changes`, { add: [courseSocial] }),
        post(`${path}/payments`, { month: monthKey(), amount: 1, method: "GPAY", reference: "R1", paidOn: todayIst() }),
        post(`${path}/class-updates/${mathsUpdate}/remind`, {}),
      ]);
      for (const r of res) expect(r.status).toBe(404);
    });

    it("the other parent's token cannot write for A either", async () => {
      const res = await post(`/v1/parent/children/${childA}/leave`, { mode: "sessions", from: day(2), reason: "x" }, otherToken);
      expect(res.status).toBe(404);
    });

    it("a staff account is refused on parent writes", async () => {
      const res = await post("/v1/parent/enquiries", { text: "Hello" }, staffToken);
      expect(res.status).toBe(403);
    });
  });

  describe("homework answer", () => {
    const sub = (hw: string, body: unknown) => post(`/v1/parent/children/${childA}/homework/${hw}/submission`, body);

    it("a typed answer is accepted and the teacher is told", async () => {
      const res = await sub(hwOpen, { text: "Solved 1 to 5" });
      expect(res.status).toBe(201);
      expect(res.body.status).toBe("submitted");
      const teacherNotes = await db().notification.count({ where: { userId: staffId, title: "Homework submitted by parent" } });
      expect(teacherNotes).toBe(1);
    });

    it("a second answer while the teacher has not checked it updates it and notifies again", async () => {
      const res = await sub(hwOpen, { text: "Solved 1 to 10" });
      expect(res.status).toBe(200);
      expect(res.body.updated).toBe(true);
      const row = await db().homeworkSubmission.findUnique({ where: { homeworkId_studentId: { homeworkId: hwOpen, studentId: childA } } });
      expect(row?.text).toBe("Solved 1 to 10");
      expect(await db().notification.count({ where: { userId: staffId, title: "Homework updated by parent" } })).toBe(1);
    });

    it("a checked answer is locked", async () => {
      const res = await sub(hwChecked, { text: "Changed my mind" });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("HOMEWORK_REVIEWED");
    });

    it("needs redo reopens the answer for a new one", async () => {
      const redo = await db().homework.create({ data: { grade: "GRADE_9", courseId: courseMaths, subject: "Maths", title: "Ex 6.1", givenOn: dbDate(day(-1)), dueOn: dbDate(day(4)), createdById: staffId } });
      await db().homeworkSubmission.create({ data: { homeworkId: redo.id, studentId: childA, text: "Try", status: "REDO", feedback: "More detail" } });
      const res = await sub(redo.id, { text: "More detail now" });
      expect(res.status).toBe(200);
      const row = await db().homeworkSubmission.findUnique({ where: { homeworkId_studentId: { homeworkId: redo.id, studentId: childA } } });
      expect(row?.status).toBe("SUBMITTED");
      expect(row?.feedback).toBeNull();
    });

    it("exactly one of typed or photo: neither and both are refused", async () => {
      expect((await sub(hwOpen, {})).status).toBe(400);
      expect((await sub(hwOpen, { text: "x", photoFileId: fileOwnPhoto })).status).toBe(400);
    });

    it("a typed answer over 1000 characters is refused", async () => {
      const res = await sub(hwOpen, { text: "a".repeat(1001) });
      expect(res.status).toBe(400);
    });

    it("a 1000 character answer fits the stored column", async () => {
      const res = await sub(hwOpen, { text: "a".repeat(1000) });
      expect([200, 201]).toContain(res.status);
      const row = await db().homeworkSubmission.findUnique({ where: { homeworkId_studentId: { homeworkId: hwOpen, studentId: childA } } });
      expect(row?.text?.length).toBe(1000);
    });

    it("a photo must be the parent's own image", async () => {
      expect((await sub(hwOpen, { photoFileId: fileOtherPhoto })).status).toBe(400);
      expect((await sub(hwOpen, { photoFileId: fileOwnPdf })).status).toBe(400);
      expect((await sub(hwOpen, { photoFileId: fileOwnPhoto })).status).toBe(200);
    });

    it("homework not in the child's courses, hidden, or older than the window is 404", async () => {
      expect((await sub(hwNotEnrolled, { text: "x" })).status).toBe(404);
      expect((await sub(hwHidden, { text: "x" })).status).toBe(404);
      expect((await sub(hwOld, { text: "x" })).status).toBe(404);
    });
  });

  describe("leave", () => {
    const leave = (body: unknown) => post(`/v1/parent/children/${childA}/leave`, body);

    it("a leave for tomorrow is created pending", async () => {
      const res = await leave({ mode: "sessions", from: day(1), sessions: ["MORNING"], reason: "Family function" });
      expect(res.status).toBe(201);
      expect(res.body.status).toBe("pending");
      const row = await db().leaveRequest.findUnique({ where: { id: res.body.id } });
      expect(row?.status).toBe("PENDING");
      expect(row?.sessions).toEqual(["MORNING"]);
    });

    it("a date in the past is refused", async () => {
      expect((await leave({ mode: "sessions", from: day(-1), reason: "Late" })).status).toBe(400);
    });

    it("the end date must not be before the start", async () => {
      expect((await leave({ mode: "range", from: day(10), to: day(9), reason: "Trip" })).status).toBe(400);
    });

    it("the reason is required and at most 300 characters", async () => {
      expect((await leave({ mode: "sessions", from: day(20), reason: "   " })).status).toBe(400);
      expect((await leave({ mode: "sessions", from: day(20), reason: "r".repeat(301) })).status).toBe(400);
    });

    it("a grade 9 child takes morning or evening, not the whole day", async () => {
      expect((await leave({ mode: "sessions", from: day(25), sessions: ["DAY"], reason: "Trip" })).status).toBe(400);
    });

    it("a leave that overlaps a pending or approved one is a conflict", async () => {
      const res = await leave({ mode: "sessions", from: day(1), sessions: ["EVENING"], reason: "Again" });
      expect(res.status).toBe(409);
    });
  });

  describe("course changes", () => {
    const change = (body: unknown) => post(`/v1/parent/children/${childA}/course-changes`, body);

    it("adding a published course for the grade is accepted as a pending request", async () => {
      const res = await change({ add: [courseSocial] });
      expect(res.status).toBe(201);
      expect(res.body.status).toBe("pending");
      const row = await db().enrolmentChange.findUnique({ where: { id: res.body.id } });
      expect(row?.addCourseIds).toEqual([courseSocial]);
      expect(row?.status).toBe("PENDING");
    });

    it("the same course cannot be requested twice", async () => {
      expect((await change({ add: [courseSocial] })).status).toBe(400);
    });

    it("an unpublished course, a course for another grade, or an enrolled course is refused", async () => {
      expect((await change({ add: [courseUnpublished] })).status).toBe(400);
      expect((await change({ add: [coursePhysics] })).status).toBe(400);
      expect((await change({ add: [courseTamil] })).status).toBe(400);
    });

    it("a mandatory course cannot be dropped, whatever the date", async () => {
      expect((await change({ drop: [courseMaths] })).status).toBe(400);
    });

    it("a course can be dropped on any day of the month (no drop window)", async () => {
      const res = await change({ drop: [courseTamil] });
      expect(res.status).toBe(201);
      expect(res.body.status).toBe("pending");
    });

    it("a course cannot be both added and dropped, and a request is not empty", async () => {
      expect((await change({ add: [courseSocial], drop: [courseSocial] })).status).toBe(400);
      expect((await change({})).status).toBe(400);
    });
  });

  describe("payment report", () => {
    const report = (body: unknown) => post(`/v1/parent/children/${childA}/payments`, body);
    const base = () => ({ month: monthKey(), amount: 1000, method: "GPAY", reference: "UTR9001", paidOn: todayIst() });

    it("a report is saved as PENDING from the parent and does not reduce the balance", async () => {
      const before = await ensureRecord(childA, monthKey());
      const res = await report(base());
      expect(res.status).toBe(201);
      expect(res.body.status).toBe("pending");
      const row = await db().payment.findUnique({ where: { id: res.body.id } });
      expect(row?.source).toBe("PARENT");
      expect(row?.status).toBe("PENDING");
      const after = await db().feeRecord.findUnique({ where: { id: before.id } });
      expect(after?.paid).toBe(0);
    });

    it("the amount may not exceed what is still due, counting reports still waiting", async () => {
      const rec = await ensureRecord(childA, monthKey());
      const left = rec.totalDue - 1000; // one report of 1000 is already pending
      expect((await report({ ...base(), amount: left + 1 })).status).toBe(400);
      expect((await report({ ...base(), amount: left })).status).toBe(201);
      expect((await report({ ...base(), amount: 1 })).status).toBe(400);
    });

    it("a future month, a future payment date, a missing reference and the office method are refused", async () => {
      expect((await report({ ...base(), month: "2099-01" })).status).toBe(400);
      expect((await report({ ...base(), paidOn: day(3) })).status).toBe(400);
      expect((await report({ ...base(), reference: "" })).status).toBe(400);
      expect((await report({ ...base(), method: "CASH" })).status).toBe(400);
    });

    it("a screenshot must be the parent's own image", async () => {
      expect((await report({ ...base(), amount: 1, screenshotFileId: fileOtherPhoto })).status).toBe(400);
    });
  });

  describe("remind teacher", () => {
    const remind = (updateId: string) => post(`/v1/parent/children/${childA}/class-updates/${updateId}/remind`, {});

    it("is refused while the course had an update within two days", async () => {
      const res = await remind(mathsUpdate);
      expect(res.status).toBe(400);
    });

    it("is allowed once a course has been quiet for more than two days, and only once a day", async () => {
      const first = await remind(tamilUpdate);
      expect(first.status).toBe(200);
      expect(first.body.notified).toBe(1);
      expect((await remind(tamilUpdate)).status).toBe(409);
      const told = await db().notification.count({ where: { userId: staffId, studentId: childA } });
      expect(told).toBe(1);
    });

    it("an update that is not the child's is 404", async () => {
      const otherUpdate = await db().classUpdate.create({ data: { authorName: "Lakshmi", grade: "GRADE_9", courseId: courseTamil, subject: "Tamil", text: "For B only", studentId: childB, homeworkStatus: "NONE", date: dbDate(day(-5)), staffId: staffId } });
      expect((await remind(otherUpdate.id)).status).toBe(404);
    });
  });

  describe("enquiry", () => {
    it("an empty or over-long question is refused", async () => {
      expect((await post("/v1/parent/enquiries", { text: "   " })).status).toBe(400);
      expect((await post("/v1/parent/enquiries", { text: "q".repeat(501) })).status).toBe(400);
    });

    it("a question is saved to the office inbox from the parent app", async () => {
      const res = await post("/v1/parent/enquiries", { text: "When is the next test?", studentId: childA });
      expect(res.status).toBe(201);
      const row = await db().enquiry.findUnique({ where: { id: res.body.id } });
      expect(row?.source).toBe("parent-app");
      expect(row?.mobile).toBe("9000000701");
      expect(row?.grade).toBe("Grade 9");
    });
  });

  describe("parent uploads", () => {
    const upload = (purpose: string, token = parentToken) =>
      request(app)
        .post(`/v1/files?purpose=${purpose}`)
        .set("x-internal-key", TEST_INTERNAL_KEY)
        .set("x-client-ip", "203.0.113.41")
        .set(auth(token))
        .set("Content-Type", "application/octet-stream")
        .set("X-File-Name", encodeURIComponent("shot.png"))
        .send(PNG);

    it("a parent can upload a payment screenshot", async () => {
      const res = await upload("PAYMENT_PROOF");
      expect(res.status).toBe(201);
      expect(res.body.name).toBe("shot.png");
    });

    it("a parent can upload a homework photo", async () => {
      expect((await upload("HOMEWORK")).status).toBe(201);
    });

    it("a parent cannot upload a staff-only file", async () => {
      expect((await upload("ASSIGNMENT")).status).toBe(403);
    });
  });
});
