import type { Grade, Prisma } from "@dd/db";
import { courseClassName, gradeLabel, gradeNumber, teachingCourseIdFor, teachingView } from "@dd/shared/domain";
import { db } from "../lib/db";
import { badRequest, forbidden, notFound } from "../lib/errors";
import type { Actor } from "../middleware/auth";
import { dbDate, todayIst, ymd } from "../lib/dates";

/**
 * Teacher scoping (scope §6.2: "Teachers see only students that match their assignments").
 *
 * A "class" is one of two things:
 *  - a subject class: grade + subject (e.g. Grade 10 · English). It is keyed by one course, the
 *    course that teaches the subject for that grade (`teachingCourseIdFor`). Its students are every
 *    active student of that grade enrolled in ANY course teaching the subject, so CBSE and State
 *    board students share one class and the subject is never listed twice.
 *  - a course class: grade + course with subject "" (Olympiad & Spell Bee, one-to-one). Its students
 *    are the students enrolled in that course.
 *
 * Admin can act on any class; staff only on classes in their TeachingAssignment rows.
 *
 * Students a staff login sees are only the students named to that teacher (StudentSubject.staffId for
 * the subject). A teacher's class is their named students in it (`classStudentsWhere(c, staffId)`), and a
 * student nobody is named for is not shown to any teacher. Admin sees every student of a class.
 */
export type ClassRef = { grade: Grade; courseId: string; subject: string };
/** One time block of a class: weekday (0 = Sunday … 6 = Saturday), "16:30" times, room. */
export type ClassSlot = { id: string; day: number; startTime: string; endTime: string; room: string | null };
export type ClassInfo = ClassRef & {
  key: string;
  label: string;
  courseName: string;
  studentCount: number;
  slots: ClassSlot[];
};

export const classKey = (c: ClassRef) => `${c.grade}.${c.courseId}.${c.subject}`;
export const classLabel = (grade: Grade, courseName: string, subject: string) => `${gradeLabel(grade)} · ${subject || courseName}`;

/** The enrolments that make a student a member of the class (see the file comment). */
export const classEnrolmentWhere = (c: Pick<ClassRef, "grade" | "courseId"> & { subject?: string }): Prisma.EnrolmentWhereInput =>
  c.subject ? { endedAt: null, course: { gradeSubjects: { path: [c.grade], array_contains: c.subject } } } : { endedAt: null, courseId: c.courseId };

/**
 * Prisma filter: the active students a teacher is named for (StudentSubject.staffId), optionally only in one
 * grade and subject. This is the only way a staff login sees a student: a student with no named teacher for a
 * subject is nobody's student until admin names one.
 */
export const assignedStudentsWhere = (staffId: string, c?: { grade?: Grade; subject?: string }): Prisma.StudentWhereInput => ({
  status: "ACTIVE",
  ...(c?.grade ? { grade: c.grade } : {}),
  subjects: { some: { staffId, ...(c?.subject ? { subject: c.subject } : {}) } },
});

/**
 * Prisma filter: active students of a class (grade + an enrolment that belongs to the class).
 * With `staffId` (a teacher, not admin), the class holds only that teacher's assigned students: for a subject
 * class, the students named to them for the subject; for a course class, the enrolled students named to them
 * for any subject.
 */
export const classStudentsWhere = (c: Pick<ClassRef, "grade" | "courseId"> & { subject?: string }, staffId?: string): Prisma.StudentWhereInput => {
  if (!staffId) return { status: "ACTIVE", grade: c.grade, enrolments: { some: classEnrolmentWhere(c) } };
  if (c.subject) return assignedStudentsWhere(staffId, { grade: c.grade, subject: c.subject });
  return { ...assignedStudentsWhere(staffId, { grade: c.grade }), enrolments: { some: classEnrolmentWhere(c) } };
};

/** The staff id to narrow a class by, or undefined for admin (who sees every student of a class). */
export const teacherOf = (a: Actor) => (a.isAdmin ? undefined : a.id);

/** Courses that are not archived, with their grade subject lists (the catalogue the class rules read). */
async function activeCatalog() {
  const courses = await db().course.findMany({ where: { archivedAt: null }, select: { id: true, name: true, category: true, pricing: true, grades: true, gradeSubjects: true } });
  return courses.map((c) => ({ ...c, gradeSubjects: (c.gradeSubjects ?? {}) as Record<string, string[]> }));
}

/** Grade and subject pairs a teacher is named for on the roster, among active students. */
async function namedSubjects(staffId: string): Promise<{ grade: Grade; subject: string }[]> {
  const rows = await db().studentSubject.findMany({ where: { staffId, student: { status: "ACTIVE" } }, select: { subject: true, student: { select: { grade: true } } } });
  const seen = new Map<string, { grade: Grade; subject: string }>();
  for (const r of rows) seen.set(`${r.student.grade}|${r.subject}`, { grade: r.student.grade, subject: r.subject });
  return [...seen.values()];
}

/**
 * The staff member's classes with student counts and timetable. A class is a teaching assignment (the admin's
 * grade and subject, with its timetable), or a grade and subject the teacher is named for on the roster, so a
 * named teacher always has their class. One entry per class, however many rows point at it.
 */
export async function staffClasses(staffId: string): Promise<ClassInfo[]> {
  const rows = await db().teachingAssignment.findMany({
    where: { staffId, course: { archivedAt: null } },
    include: { course: { select: { name: true, category: true, pricing: true } }, slots: { orderBy: [{ day: "asc" }, { startTime: "asc" }] } },
  });
  const catalog = await activeCatalog();
  const refs: (ClassRef & { courseName: string; slots: ClassSlot[] })[] = rows.map((r) => ({
    grade: r.grade,
    courseId: r.courseId,
    subject: r.subject,
    courseName: r.subject ? r.course.name : courseClassName(r.course),
    slots: r.slots.map((s) => ({ id: s.id, day: s.day, startTime: s.startTime, endTime: s.endTime, room: s.room })),
  }));
  for (const n of await namedSubjects(staffId)) {
    if (refs.some((r) => r.grade === n.grade && r.subject === n.subject)) continue;
    const courseId = teachingCourseIdFor(catalog, n.grade, n.subject);
    const course = catalog.find((c) => c.id === courseId);
    if (courseId && course) refs.push({ grade: n.grade, courseId, subject: n.subject, courseName: course.name, slots: [] });
  }
  const seen = new Set<string>();
  const out: ClassInfo[] = [];
  for (const r of refs) {
    const key = classKey(r);
    if (seen.has(key)) continue;
    seen.add(key);
    const studentCount = await db().student.count({ where: classStudentsWhere(r, staffId) });
    out.push({ grade: r.grade, courseId: r.courseId, subject: r.subject, key, label: classLabel(r.grade, r.courseName, r.subject), courseName: r.courseName, studentCount, slots: r.slots });
  }
  // Highest grade first (matches the designs: Grade 10 · Maths, Grade 9 · Maths, Grade 9 · Science).
  return out.sort((a, b) => gradeNumber(b.grade) - gradeNumber(a.grade) || a.label.localeCompare(b.label));
}

/** The classes a teacher works in: only the ones with students named to them. Teacher screens use this list. */
export async function teacherClasses(staffId: string): Promise<ClassInfo[]> {
  return (await staffClasses(staffId)).filter((c) => c.studentCount > 0);
}

/** Students a teacher is named for, each counted once across subjects. */
export async function teacherStudentCount(staffId: string): Promise<number> {
  return db().student.count({ where: assignedStudentsWhere(staffId) });
}

/**
 * The attendance groups a teacher marks: each grade and course that their named students are enrolled in,
 * with how many of those students are the teacher's. Attendance is recorded per course, so a State board
 * student named to the teacher is marked under the State board course.
 */
export async function teacherAttendanceGroups(staffId: string): Promise<{ grade: Grade; courseId: string; studentCount: number }[]> {
  const enrolments = await db().enrolment.findMany({ where: { endedAt: null, student: assignedStudentsWhere(staffId) }, select: { courseId: true, student: { select: { grade: true } } } });
  const keys = new Map<string, { grade: Grade; courseId: string }>();
  for (const e of enrolments) keys.set(`${e.student.grade}.${e.courseId}`, { grade: e.student.grade, courseId: e.courseId });
  const groups = [...keys.values()];
  const counts = await Promise.all(groups.map((g) => db().student.count({ where: classStudentsWhere(g, staffId) })));
  return groups.map((g, i) => ({ ...g, studentCount: counts[i]! })).filter((g) => g.studentCount > 0);
}

/** Every class for admin: each grade's subjects once, and each course with no subject list as a whole. */
export async function allClasses(): Promise<ClassInfo[]> {
  const view = teachingView(await activeCatalog());
  const out: ClassInfo[] = [];
  for (const c of view) {
    for (const grade of c.grades) {
      const subjects = c.gradeSubjects[grade] ?? [];
      const targets = subjects.length ? subjects : [""];
      for (const subject of targets) {
        const ref = { grade: grade as Grade, courseId: c.id, subject };
        const courseName = subject ? c.name : courseClassName(c);
        const studentCount = await db().student.count({ where: classStudentsWhere(ref) });
        out.push({ ...ref, key: classKey(ref), label: classLabel(ref.grade, courseName, subject), courseName, studentCount, slots: [] });
      }
    }
  }
  return out.sort((a, b) => gradeNumber(b.grade) - gradeNumber(a.grade) || a.label.localeCompare(b.label));
}

/**
 * Throws unless the actor may act on this class. A subject class must use its teaching course
 * (the one id the class is keyed by). A course class (no subject, e.g. attendance) is open to a teacher
 * who teaches any subject that course covers in that grade, or who is assigned the course as a whole.
 */
export async function assertClassAccess(a: Actor, c: Pick<ClassRef, "grade" | "courseId"> & { subject?: string }) {
  const catalog = await activeCatalog();
  const course = catalog.find((x) => x.id === c.courseId);
  if (!course) {
    const archived = await db().course.findUnique({ where: { id: c.courseId }, select: { id: true } });
    throw archived ? badRequest("That course is archived.") : notFound("That course");
  }
  if (!course.grades.includes(c.grade)) throw forbidden("That course isn't offered for this grade.");
  const subject = c.subject ?? "";
  if (subject && teachingCourseIdFor(catalog, c.grade, subject) !== c.courseId) throw badRequest("Choose the class again. Its subject is taught under another course.");
  if (a.isAdmin) return;
  // The teacher's own classes: their teaching assignments and the grades and subjects they are named for.
  const mine = (await staffClasses(a.id)).filter((m) => m.grade === c.grade);
  const ok = subject
    ? mine.some((m) => m.subject === subject)
    : mine.some((m) => (m.subject ? (course.gradeSubjects as Record<string, string[] | undefined>)[c.grade]?.includes(m.subject) : m.courseId === c.courseId));
  if (!ok) throw forbidden("You're not assigned to this class.");
}

/**
 * Prisma filter for every student the actor may see: admin sees all; a staff login sees only the students
 * named to them for a subject (assignedStudentsWhere).
 */
export async function visibleStudentsWhere(a: Actor): Promise<Prisma.StudentWhereInput> {
  if (a.isAdmin) return {};
  return assignedStudentsWhere(a.id);
}

/**
 * The subjects a teacher teaches (roster): one group per grade and subject, with the active students
 * in it. Empty when they teach no roster subjects.
 */
export async function staffSubjectGroups(staffId: string) {
  const rows = await db().studentSubject.findMany({
    where: { staffId, student: { status: "ACTIVE" } },
    select: { subject: true, student: { select: { id: true, grade: true } } },
  });
  const groups = new Map<string, { grade: Grade; subject: string; studentIds: string[] }>();
  for (const r of rows) {
    const key = `${r.student.grade}|${r.subject}`;
    const g = groups.get(key) ?? { grade: r.student.grade, subject: r.subject, studentIds: [] };
    g.studentIds.push(r.student.id);
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => gradeNumber(b.grade) - gradeNumber(a.grade) || a.subject.localeCompare(b.subject));
}

export async function assertStudentAccess(a: Actor, studentId: string) {
  if (a.isAdmin) return;
  const where = await visibleStudentsWhere(a);
  const found = await db().student.findFirst({ where: { AND: [{ id: studentId }, where] }, select: { id: true } });
  if (!found) throw forbidden("This student isn't in your classes.");
}

/** Student ids of a class (active only). With `staffId`, only that teacher's assigned students. */
export async function classStudentIds(c: Pick<ClassRef, "grade" | "courseId"> & { subject?: string }, staffId?: string) {
  return (await db().student.findMany({ where: classStudentsWhere(c, staffId), select: { id: true } })).map((s) => s.id);
}

/**
 * The usual tutor whose class this staff member covers on `date` (a timetable cover), for a grade and course.
 * Null when they are not covering that class that day.
 */
export async function coveredTutorFor(staffId: string, c: { grade: Grade; courseId: string }, date: string): Promise<string | null> {
  const cover = await db().timetableCover.findFirst({
    where: { staffId, date: dbDate(date), slot: { teachingAssignment: { grade: c.grade, courseId: c.courseId } } },
    select: { slot: { select: { teachingAssignment: { select: { staffId: true } } } } },
  });
  return cover?.slot.teachingAssignment.staffId ?? null;
}

/**
 * Attendance tutor for a class on a date. A teacher's own class (or an admin) uses their own id; a class they
 * cover that day uses the usual tutor's students. Throws the usual access error when neither applies.
 */
export async function attendanceTutorFor(a: Actor, c: { grade: Grade; courseId: string }, date: string): Promise<string | undefined> {
  if (a.isAdmin) {
    await assertClassAccess(a, c);
    return undefined;
  }
  const cover = await coveredTutorFor(a.id, c, date);
  if (!cover) {
    await assertClassAccess(a, c);
    return a.id;
  }
  try {
    await assertClassAccess(a, c);
    return a.id;
  } catch {
    return cover;
  }
}

/**
 * An approved change to one class on one date. CANCEL is a holiday for that day; POSTPONE and PREPONE mean the class
 * is taken on another date (the original date is blocked). Null when the class runs as timetabled.
 */
export async function classDayStatus(grade: Grade, courseId: string, date: string): Promise<{ kind: "HOLIDAY" } | { kind: "MOVED"; newDate: string; newStart: string; newEnd: string } | null> {
  const r = await db().classDayRequest.findFirst({
    where: {
      status: "APPROVED",
      date: dbDate(date),
      slot: { teachingAssignment: { grade, courseId } },
      OR: [{ kind: { in: ["POSTPONE", "PREPONE"] } }, { kind: "CANCEL", resolution: "HOLIDAY" }],
    },
    select: { kind: true, newDate: true, newStart: true, newEnd: true },
    orderBy: { reviewedAt: "desc" },
  });
  if (!r) return null;
  if (r.kind === "CANCEL") return { kind: "HOLIDAY" };
  return { kind: "MOVED", newDate: r.newDate ? ymd(r.newDate) : "", newStart: r.newStart ?? "", newEnd: r.newEnd ?? "" };
}

/** Classes this staff member covers on `date`, as attendance groups (students are the usual tutor's). */
export async function coverAttendanceGroups(staffId: string, date: string): Promise<{ grade: Grade; courseId: string; studentCount: number }[]> {
  const covers = await db().timetableCover.findMany({
    where: { staffId, date: dbDate(date) },
    select: { slot: { select: { teachingAssignment: { select: { grade: true, courseId: true, staffId: true } } } } },
  });
  const groups = new Map<string, { grade: Grade; courseId: string; tutorId: string }>();
  for (const c of covers) {
    const t = c.slot.teachingAssignment;
    groups.set(`${t.grade}.${t.courseId}`, { grade: t.grade, courseId: t.courseId, tutorId: t.staffId });
  }
  return Promise.all(
    [...groups.values()].map(async (g) => ({ grade: g.grade, courseId: g.courseId, studentCount: await db().student.count({ where: classStudentsWhere({ grade: g.grade, courseId: g.courseId }, g.tutorId) }) })),
  );
}

/** A teacher's attendance tabs for today: their own classes, plus any class they cover today. */
export async function attendanceGroupsToday(staffId: string) {
  const own = await teacherAttendanceGroups(staffId);
  const seen = new Set(own.map((g) => `${g.grade}.${g.courseId}`));
  const covered = (await coverAttendanceGroups(staffId, todayIst())).filter((g) => !seen.has(`${g.grade}.${g.courseId}`));
  return [...own, ...covered];
}
