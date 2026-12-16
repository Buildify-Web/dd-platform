import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { addDays, addMonths, dbDate, monthBounds, todayIst } from "../src/lib/dates";
import { db, disconnectDb } from "../src/lib/db";
import { hashPassword } from "../src/lib/crypto";
import { resetAllLimits } from "../src/modules/auth/limits";
import { TEST_INTERNAL_KEY, useTestEnv } from "./helpers";

/**
 * Phase 3: parent read routes for one child. Covers access (a child not linked to the parent is a 404,
 * and a staff account is refused), and each visibility rule. Runs only when TEST_DATABASE_URL is set
 * (the tables are wiped):
 *   TEST_DATABASE_URL=postgresql://…/dd_auth_test pnpm --filter @dd/backend test -- parent-reads
 */
const enabled = !!process.env.TEST_DATABASE_URL;
const PASSWORD = "ParentPass1";
const day = (offset: number) => addDays(todayIst(), offset);

describe.skipIf(!enabled)("parent read routes (database)", () => {
  let app: ReturnType<typeof createApp>;
  let parentToken = "";
  let staffToken = "";
  let childA = "";
  let childB = "";
  let courseM = "";
  let courseT = "";
  let fileHomeworkPhoto = "";
  let fileUnrelated = "";
  let fileAssignment = "";
  let fileDeleted = "";
  let paymentOfB = "";
  let paymentOfA = "";
  let notificationA = "";

  const get = (path: string, token = parentToken) =>
    request(app).get(path).set("x-internal-key", TEST_INTERNAL_KEY).set("x-client-ip", "203.0.113.40").set("Authorization", `Bearer ${token}`);

  async function signIn(email: string, portal: "parent" | "staff"): Promise<string> {
    const res = await request(app)
      .post("/v1/auth/login")
      .set("x-internal-key", TEST_INTERNAL_KEY)
      .set("x-client-ip", "203.0.113.40")
      .send({ email, password: PASSWORD, portal, rememberMe: true });
    expect(res.status).toBe(200);
    return res.body.token as string;
  }

  beforeAll(async () => {
    useTestEnv();
    app = createApp();
    resetAllLimits();
    // Static statement, no input. The test database is throwaway.
    await db().$executeRawUnsafe(
      `TRUNCATE "Notification", "FeeEvent", "FeeReminder", "Payment", "FeeCharge", "FeeRecord", "Mark", "Test", "HomeworkSubmission", "Homework", "ClassUpdate", "AttendanceRecord", "LeaveRequest", "TimetableSlot", "TeachingAssignment", "QuestionPaper", "Assignment", "AssignmentView", "EnrolmentChange", "CompetitionRegistration", "StoredFile", "StudentParent", "StudentSubject", "Enrolment", "Course", "Student", "Session", "AuthToken", "PasswordHistory", "AuthEvent", "User" CASCADE`,
    );
    const passwordHash = await hashPassword(PASSWORD);
    const parent = await db().user.create({ data: { email: "reads.parent@example.test", name: "Ishani", role: "PARENT", status: "ACTIVE", passwordHash } });
    const other = await db().user.create({ data: { email: "reads.other@example.test", name: "Other", role: "PARENT", status: "ACTIVE", passwordHash } });
    const staff = await db().user.create({ data: { email: "reads.staff@example.test", name: "Staff", role: "STAFF", status: "ACTIVE", passwordHash } });

    // Courses: Maths (Grade 9 and 10) and Tamil.
    const maths = await db().course.create({ data: { name: "Mathematics", category: "SUBJECT", grades: ["GRADE_9"], monthlyFee: 2400, subjects: ["Maths"], gradeSubjects: { GRADE_9: ["Maths"] } } });
    const tamil = await db().course.create({ data: { name: "Tamil", category: "OTHER", grades: ["GRADE_9"], monthlyFee: 900, subjects: ["Tamil"], gradeSubjects: { GRADE_9: ["Tamil"] } } });
    courseM = maths.id;
    courseT = tamil.id;

    // Child A is linked to the parent; child B belongs to someone else.
    const a = await db().student.create({ data: { code: "DD-R101", name: "Child A", grade: "GRADE_9", mobile: "9000000601" } });
    const b = await db().student.create({ data: { code: "DD-R102", name: "Child B", grade: "GRADE_9", mobile: "9000000602" } });
    childA = a.id;
    childB = b.id;
    await db().studentParent.create({ data: { userId: parent.id, studentId: a.id } });
    await db().studentParent.create({ data: { userId: other.id, studentId: b.id } });

    // A joined Maths and Tamil; B joined Maths only. A joined Tamil ten days ago, with no update yet.
    await db().enrolment.create({ data: { studentId: a.id, courseId: maths.id, startedAt: new Date(`${day(-30)}T05:00:00Z`) } });
    await db().enrolment.create({ data: { studentId: a.id, courseId: tamil.id, startedAt: new Date(`${day(-10)}T05:00:00Z`) } });
    await db().enrolment.create({ data: { studentId: b.id, courseId: maths.id, startedAt: new Date(`${day(-30)}T05:00:00Z`) } });

    // Timetable: a Maths class at 10:00 today (weekday), taught by the staff member.
    const ta = await db().teachingAssignment.create({ data: { staffId: staff.id, grade: "GRADE_9", courseId: maths.id, subject: "Maths" } });
    await db().timetableSlot.create({ data: { teachingAssignmentId: ta.id, day: new Date(`${todayIst()}T00:00:00Z`).getUTCDay(), startTime: "10:00", endTime: "11:00", room: "Room 2" } });

    // Files. The photo is A's submission; the assignment file is for A's class; the unrelated file
    // belongs to nothing a parent can see; the deleted one is an assignment that was removed.
    const mkFile = (purpose: "HOMEWORK" | "ASSIGNMENT" | "PAYMENT_PROOF", name: string) =>
      db().storedFile.create({ data: { purpose, originalName: name, mimeType: "application/pdf", size: 10, storageKey: `t-${name}-${Math.random()}` } });
    fileHomeworkPhoto = (await mkFile("HOMEWORK", "sum.jpg")).id;
    fileUnrelated = (await mkFile("HOMEWORK", "other.jpg")).id;
    fileAssignment = (await mkFile("ASSIGNMENT", "worksheet.pdf")).id;
    fileDeleted = (await mkFile("ASSIGNMENT", "old.pdf")).id;

    // Homework. H1: submitted by A with a photo. H2: reviewed (submitted 40 days ago). H3: hidden by the
    // cleanup job. H4: not started by A.
    const h1 = await db().homework.create({ data: { grade: "GRADE_9", courseId: maths.id, subject: "Maths", title: "Ex 4.2", details: "Q1 to Q5", givenOn: dbDate(day(-2)), dueOn: dbDate(day(3)) } });
    const h2 = await db().homework.create({ data: { grade: "GRADE_9", courseId: maths.id, subject: "Maths", title: "Ex 3.1", givenOn: dbDate(day(-20)), dueOn: dbDate(day(-15)) } });
    const h3 = await db().homework.create({ data: { grade: "GRADE_9", courseId: tamil.id, subject: "Tamil", title: "Essay", givenOn: dbDate(day(-25)), dueOn: dbDate(day(-20)) } });
    await db().homework.create({ data: { grade: "GRADE_9", courseId: maths.id, subject: "Maths", title: "Ex 5.1", givenOn: dbDate(day(-1)), dueOn: dbDate(day(4)) } });
    await db().homeworkSubmission.create({ data: { homeworkId: h1.id, studentId: a.id, text: "Done", imageFileId: fileHomeworkPhoto, status: "SUBMITTED", submittedAt: new Date(`${day(-1)}T06:00:00Z`) } });
    await db().homeworkSubmission.create({ data: { homeworkId: h2.id, studentId: a.id, text: "Done", status: "CHECKED", feedback: "Well done", checkedAt: new Date(`${day(-5)}T06:00:00Z`), submittedAt: new Date(`${day(-40)}T06:00:00Z`) } });
    await db().homeworkSubmission.create({ data: { homeworkId: h3.id, studentId: a.id, text: "Essay", status: "CHECKED", checkedAt: new Date(`${day(-30)}T06:00:00Z`), submittedAt: new Date(`${day(-45)}T06:00:00Z`), hiddenAt: new Date(`${day(-10)}T06:00:00Z`) } });

    // Class updates. U1: whole class, yesterday. U2: for child B only (not A's). U3: four months old.
    await db().classUpdate.create({ data: { authorName: "Ms. Lakshmi", grade: "GRADE_9", courseId: maths.id, subject: "Maths", text: "Covered quadratic equations", homeworkStatus: "GIVEN", date: dbDate(day(-1)) } });
    await db().classUpdate.create({ data: { authorName: "Ms. Lakshmi", grade: "GRADE_9", courseId: maths.id, subject: "Maths", text: "Only for B", studentId: b.id, homeworkStatus: "NONE", date: dbDate(day(-1)) } });
    await db().classUpdate.create({ data: { authorName: "Mr. Karthik", grade: "GRADE_9", courseId: tamil.id, subject: "Tamil", text: "Old update", homeworkStatus: "NONE", date: dbDate(day(-120)) } });

    // Attendance: checked in today by RFID (a whole-day mark, no class yet); absent in Maths the day before (per class).
    await db().attendanceRecord.create({ data: { studentId: a.id, date: dbDate(todayIst()), session: "DAY", classKey: "", classStart: "", status: "PRESENT", source: "RFID", rfidAt: new Date() } });
    await db().attendanceRecord.create({ data: { studentId: a.id, date: dbDate(day(-1)), session: "DAY", classKey: `GRADE_9.${maths.id}.Maths`, classStart: "10:00", status: "ABSENT", source: "MANUAL" } });

    await db().leaveRequest.create({ data: { kind: "STUDENT", studentId: a.id, fromDate: dbDate(day(5)), toDate: dbDate(day(5)), sessions: ["MORNING"], reason: "Family function", status: "PENDING" } });

    // Fees: last month is partly paid (₹1,800 still due). A GPay payment is waiting for the office.
    const prev = addMonths(`${todayIst().slice(0, 7)}-01`, -1).slice(0, 7);
    const record = await db().feeRecord.create({
      data: {
        studentId: a.id,
        month: prev,
        totalDue: 3300,
        paid: 1500,
        status: "PARTIAL",
        charges: { create: [{ type: "COURSE", label: "Mathematics", amount: 2400 }, { type: "COURSE", label: "Tamil", amount: 900 }] },
        events: { create: [{ text: "Payment recorded ₹1,500", actor: "Office", amount: 1500, kind: "payment" }] },
      },
    });
    const pA = await db().payment.create({ data: { studentId: a.id, recordId: record.id, amount: 1500, method: "GPAY", reference: "UTR123", paidOn: dbDate(day(-2)), source: "PARENT", status: "PENDING", submittedByName: "Ishani" } });
    paymentOfA = pA.id;
    const recordB = await db().feeRecord.create({ data: { studentId: b.id, month: prev, totalDue: 2400, paid: 0, status: "UNPAID" } });
    const pB = await db().payment.create({ data: { studentId: b.id, recordId: recordB.id, amount: 500, method: "BANK_TRANSFER", paidOn: dbDate(day(-2)), source: "PARENT", status: "PENDING" } });
    paymentOfB = pB.id;

    // Marks: Unit Test 1 is released (A scored 42 of 50); Unit Test 2 is not released yet.
    const t1 = await db().test.create({ data: { name: "Unit Test 1", grade: "GRADE_9", courseId: maths.id, subject: "Maths", maxMarks: 50, resultsVisible: true, heldOn: dbDate(day(-20)) } });
    await db().mark.create({ data: { testId: t1.id, studentId: a.id, score: 42 } });
    const t2 = await db().test.create({ data: { name: "Unit Test 2", grade: "GRADE_9", courseId: maths.id, subject: "Maths", maxMarks: 50, resultsVisible: false, heldOn: dbDate(day(-2)) } });
    await db().mark.create({ data: { testId: t2.id, studentId: a.id, score: 30 } });

    // Papers: active for A's class; awaiting approval stays hidden.
    const paperFile = await mkFile("HOMEWORK", "paper.pdf");
    await db().questionPaper.create({ data: { title: "Unit Test 1", grade: "GRADE_9", courseId: maths.id, subject: "Maths", fileId: paperFile.id, status: "ACTIVE", activatedAt: new Date() } });
    await db().questionPaper.create({ data: { title: "Unit Test 3", grade: "GRADE_9", courseId: maths.id, subject: "Maths", fileId: paperFile.id, status: "AWAITING" } });

    // Assignments: A's class gets one live assignment; a deleted one and one for child B stay hidden.
    await db().assignment.create({ data: { title: "Polynomials", grade: "GRADE_9", courseId: maths.id, subject: "Maths", fileId: fileAssignment, instructions: "Solve the worksheet.", dueOn: dbDate(day(5)) } });
    await db().assignment.create({ data: { title: "Old worksheet", grade: "GRADE_9", courseId: maths.id, subject: "Maths", fileId: fileDeleted, deletedAt: new Date() } });
    await db().assignment.create({ data: { title: "Only for B", grade: "GRADE_9", courseId: maths.id, subject: "Maths", fileId: fileAssignment, studentId: b.id } });

    // Enrolment request for English is pending.
    const english = await db().course.create({ data: { name: "English", category: "OTHER", grades: ["GRADE_9"], monthlyFee: 900, subjects: ["English"], gradeSubjects: { GRADE_9: ["English"] } } });
    await db().enrolmentChange.create({ data: { code: "ENR-R001", studentId: a.id, addCourseIds: [english.id], removeCourseIds: [], status: "PENDING" } });

    // Notifications: one unread fee notice for A, one read homework notice for A, one unread for B.
    const nA = await db().notification.create({ data: { recipientType: "PARENT", studentId: a.id, category: "FEES", title: "Fees due", body: "₹1,800 due" } });
    notificationA = nA.id;
    await db().notification.create({ data: { recipientType: "PARENT", studentId: a.id, category: "HOMEWORK", title: "Feedback", body: "Well done", readAt: new Date() } });
    await db().notification.create({ data: { recipientType: "PARENT", studentId: b.id, category: "FEES", title: "B fees", body: "Due" } });

    parentToken = await signIn("reads.parent@example.test", "parent");
    staffToken = await signIn("reads.staff@example.test", "staff");
  });

  afterAll(async () => {
    await disconnectDb();
  });

  describe("access", () => {
    const paths = (id: string) => [
      `/v1/parent/children/${id}/home`,
      `/v1/parent/children/${id}/timetable`,
      `/v1/parent/children/${id}/homework`,
      `/v1/parent/children/${id}/class-updates`,
      `/v1/parent/children/${id}/attendance`,
      `/v1/parent/children/${id}/leave`,
      `/v1/parent/children/${id}/fees`,
      `/v1/parent/children/${id}/payments`,
      `/v1/parent/children/${id}/marks`,
      `/v1/parent/children/${id}/papers`,
      `/v1/parent/children/${id}/assignments`,
      `/v1/parent/children/${id}/enrolments`,
    ];

    it("a child linked to another parent is a 404 on every route, never a 403", async () => {
      for (const path of paths(childB)) {
        expect((await get(path)).status, path).toBe(404);
      }
    });

    it("a child id that is not a uuid is a 404", async () => {
      expect((await get("/v1/parent/children/not-a-real-id/home")).status).toBe(404);
    });

    it("the linked child is readable on every route", async () => {
      for (const path of paths(childA)) {
        expect((await get(path)).status, path).toBe(200);
      }
    });

    it("a staff account is refused on the parent routes", async () => {
      expect((await get(`/v1/parent/children/${childA}/homework`, staffToken)).status).toBe(403);
    });

    it("a payment of another child is a 404", async () => {
      expect((await get(`/v1/parent/children/${childA}/payments/${paymentOfB}`)).status).toBe(404);
      expect((await get(`/v1/parent/children/${childA}/payments/${paymentOfA}`)).status).toBe(200);
    });
  });

  describe("homework", () => {
    it("lists to-do, submitted and reviewed items, and leaves out the one the cleanup job hid", async () => {
      const res = await get(`/v1/parent/children/${childA}/homework`);
      const titles = res.body.homework.map((h: { title: string }) => h.title).sort();
      expect(titles).toEqual(["Ex 3.1", "Ex 4.2", "Ex 5.1"]);
      const byTitle = Object.fromEntries(res.body.homework.map((h: { title: string; status: string }) => [h.title, h.status]));
      expect(byTitle).toEqual({ "Ex 3.1": "reviewed", "Ex 4.2": "submitted", "Ex 5.1": "todo" });
    });

    it("filters by state, and a reviewed item shows the date it leaves the list (one month after submission)", async () => {
      const reviewed = await get(`/v1/parent/children/${childA}/homework?state=reviewed`);
      expect(reviewed.body.homework).toEqual([
        expect.objectContaining({ title: "Ex 3.1", feedback: "Well done", removeOn: addMonths(day(-40), 1) }),
      ]);
      const todo = await get(`/v1/parent/children/${childA}/homework?state=todo`);
      expect(todo.body.homework.map((h: { title: string }) => h.title)).toEqual(["Ex 5.1"]);
    });

    it("an item still awaiting review has no removal date", async () => {
      const res = await get(`/v1/parent/children/${childA}/homework?state=submitted`);
      expect(res.body.homework[0]).toEqual(expect.objectContaining({ title: "Ex 4.2", removeOn: null, answer: expect.objectContaining({ photoFileId: fileHomeworkPhoto }) }));
    });
  });

  describe("class updates", () => {
    it("shows the class update and not the one written for another student", async () => {
      const res = await get(`/v1/parent/children/${childA}/class-updates`);
      expect(res.status).toBe(200);
      expect(res.body.updates.map((u: { text: string }) => u.text)).toEqual(["Covered quadratic equations"]);
    });

    it("refuses a range that goes back more than three months", async () => {
      const res = await get(`/v1/parent/children/${childA}/class-updates?from=${day(-200)}`);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    });

    it("lets the parent nudge the teacher only when a course has been quiet for more than two days", async () => {
      const res = await get(`/v1/parent/children/${childA}/class-updates`);
      const maths = res.body.courses.find((c: { courseName: string }) => c.courseName === "Mathematics");
      const tamil = res.body.courses.find((c: { courseName: string }) => c.courseName === "Tamil");
      expect(maths.canRemind).toBe(false);
      expect(tamil.canRemind).toBe(true);
    });
  });

  describe("home, timetable and attendance", () => {
    it("the home summary gives today's attendance, the plan, homework counts and unread notices", async () => {
      const res = await get(`/v1/parent/children/${childA}/home`);
      expect(res.status).toBe(200);
      expect(res.body.today.attendance).toEqual([expect.objectContaining({ classKey: null, classStart: null, status: "PRESENT" })]);
      expect(res.body.today.plan).toEqual([expect.objectContaining({ subject: "Maths", startTime: "10:00", teacherName: "Staff", room: "Room 2" })]);
      expect(res.body.homework).toEqual({ todo: 1, feedback: 1 });
      expect(res.body.unreadNotifications).toBe(1);
    });

    it("the timetable lists the classes for the child's enrolled courses only", async () => {
      const res = await get(`/v1/parent/children/${childA}/timetable`);
      expect(res.body.slots).toHaveLength(1);
      expect(res.body.slots[0]).toEqual(expect.objectContaining({ subject: "Maths", startTime: "10:00", endTime: "11:00" }));
    });

    it("attendance totals count class marks (a whole-day mark only on a day with none) and lists classes still waiting for a mark today", async () => {
      const res = await get(`/v1/parent/children/${childA}/attendance`);
      // Today: the gate tap counts (no class marked today). Yesterday: one class mark, Absent.
      expect(res.body.totals).toEqual({ present: 1, absent: 1, leave: 0 });
      expect(res.body.records.find((r: { label: string; status: string }) => r.label === "Maths" && r.status === "ABSENT")).toEqual(expect.objectContaining({ classStart: "10:00" }));
      // The Maths class runs today at 10:00 and has no class mark yet.
      expect(res.body.pendingToday).toEqual([{ label: "Maths", startTime: "10:00" }]);
    });

    it("attendance for a month outside the record returns no records", async () => {
      const { from } = monthBounds("2001-01");
      expect(from).toBe("2001-01-01");
      const res = await get(`/v1/parent/children/${childA}/attendance?month=2001-01`);
      expect(res.body.records).toEqual([]);
      expect(res.body.pendingToday).toEqual([]);
    });
  });

  describe("leave", () => {
    it("lists the child's leave requests with the office decision still pending", async () => {
      const res = await get(`/v1/parent/children/${childA}/leave`);
      expect(res.body.leave).toEqual([expect.objectContaining({ reason: "Family function", status: "PENDING", sessions: ["MORNING"] })]);
    });
  });

  describe("fees and payments", () => {
    it("shows the balance still due in each month, and the month's charges and history", async () => {
      const prev = addMonths(`${todayIst().slice(0, 7)}-01`, -1).slice(0, 7);
      const res = await get(`/v1/parent/children/${childA}/fees?month=${prev}`);
      expect(res.status).toBe(200);
      expect(res.body.months).toEqual(expect.arrayContaining([expect.objectContaining({ month: prev, balance: 1800, status: "PARTIAL" })]));
      expect(res.body.record.charges.map((c: { label: string }) => c.label).sort()).toEqual(["Mathematics", "Tamil"]);
      expect(res.body.record.history[0]).toEqual(expect.objectContaining({ text: "Payment recorded ₹1,500", amount: 1500 }));
    });

    it("lists payments with their office status, and gives the details of one", async () => {
      const list = await get(`/v1/parent/children/${childA}/payments`);
      expect(list.body.payments).toEqual([expect.objectContaining({ id: paymentOfA, status: "PENDING", statusLabel: "Waiting for office check", methodLabel: "GPay", reference: "UTR123" })]);
      const detail = await get(`/v1/parent/children/${childA}/payments/${paymentOfA}`);
      expect(detail.body.payment).toEqual(expect.objectContaining({ id: paymentOfA, recordedByOffice: false }));
      expect(detail.body.balanceAfter).toBe(1800);
    });
  });

  describe("marks", () => {
    it("shows only released tests, and the average over the marks that exist", async () => {
      const res = await get(`/v1/parent/children/${childA}/marks`);
      expect(res.body.tests.map((t: { name: string }) => t.name)).toEqual(["Unit Test 1"]);
      expect(res.body.tests[0]).toEqual(expect.objectContaining({ score: 42, maxMarks: 50 }));
      expect(res.body.average).toEqual({ scored: 42, max: 50, percent: 84 });
    });
  });

  describe("papers, assignments and enrolments", () => {
    it("lists upcoming competitions for the child's grade only, with their sub-events", async () => {
      const upcoming = await db().competition.create({
        data: { name: "Olympiad (parent list)", date: new Date("2099-01-10T00:00:00Z"), grades: ["GRADE_9"], registrationFee: 0, subCompetitions: { create: [{ name: "Written", fee: 300, sortOrder: 0 }] } },
      });
      await db().competition.create({
        data: { name: "Other grade (parent list)", date: new Date("2099-01-10T00:00:00Z"), grades: ["GRADE_3"], registrationFee: 100 },
      });
      await db().competition.create({
        data: { name: "Past (parent list)", date: new Date("2000-01-10T00:00:00Z"), grades: ["GRADE_9"], registrationFee: 100 },
      });
      const res = await get(`/v1/parent/children/${childA}/competition-options`);
      expect(res.status).toBe(200);
      expect(res.body.rows.map((c: { id: string }) => c.id)).toEqual([upcoming.id]);
      expect(res.body.rows[0].subCompetitions).toEqual([expect.objectContaining({ name: "Written", fee: 300 })]);
      // This file does not truncate competitions: remove what this test added.
      await db().competition.deleteMany({ where: { name: { endsWith: "(parent list)" } } });
    });

    it("shows only active papers", async () => {
      const res = await get(`/v1/parent/children/${childA}/papers`);
      expect(res.body.papers.map((p: { title: string }) => p.title)).toEqual(["Unit Test 1"]);
    });

    it("shows live assignments for the class and for this child, not deleted ones or another child's", async () => {
      const res = await get(`/v1/parent/children/${childA}/assignments`);
      expect(res.body.assignments.map((a: { title: string }) => a.title)).toEqual(["Polynomials"]);
      expect(res.body.assignments[0]).toEqual(expect.objectContaining({ instructions: "Solve the worksheet.", fileName: "worksheet.pdf" }));
    });

    it("every enrolment can be dropped at any time, and the enrolment change requests are listed", async () => {
      const res = await get(`/v1/parent/children/${childA}/enrolments`);
      expect(res.body.enrolments.every((e: { canDrop: boolean }) => e.canDrop === true)).toBe(true);
      expect(res.body.enrolments.map((e: { courseName: string }) => e.courseName).sort()).toEqual(["Mathematics", "Tamil"]);
      expect(res.body.changes).toEqual([expect.objectContaining({ code: "ENR-R001", status: "PENDING", addCourses: ["English"] })]);
    });
  });

  describe("files", () => {
    it("issues a signed link for a homework photo the child submitted", async () => {
      const res = await get(`/v1/parent/files/${fileHomeworkPhoto}/link`);
      expect(res.status).toBe(200);
      expect(res.body.path).toMatch(/^\/v1\/public\/files\//);
    });

    it("issues a link for a live assignment file", async () => {
      expect((await get(`/v1/parent/files/${fileAssignment}/link`)).status).toBe(200);
    });

    it("refuses a file that belongs to nothing the parent can see", async () => {
      expect((await get(`/v1/parent/files/${fileUnrelated}/link`)).status).toBe(404);
    });

    it("refuses an assignment file that was deleted", async () => {
      expect((await get(`/v1/parent/files/${fileDeleted}/link`)).status).toBe(404);
    });
  });

  describe("notifications", () => {
    it("counts the unread notices and filters by category", async () => {
      const all = await get("/v1/parent/notifications");
      expect(all.body.unreadCount).toBe(1);
      expect(all.body.notifications.map((n: { title: string }) => n.title).sort()).toEqual(["Feedback", "Fees due"]);
      const fees = await get("/v1/parent/notifications?category=FEES");
      expect(fees.body.notifications.map((n: { id: string }) => n.id)).toEqual([notificationA]);
    });

    it("a child who is not linked gives no notices", async () => {
      const res = await get(`/v1/parent/notifications?studentId=${childB}`);
      expect(res.body.notifications).toEqual([]);
    });
  });
});

