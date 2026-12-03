import "server-only";
import { courseTitle, gradeNumber, teachingView, type Board, type CoursePricing, type Grade, type LearningMode } from "@dd/shared/domain";
import { cache } from "react";
import { courseLabel, subjectsFor } from "./subjects";
import { api } from "./api";
import { requireRole } from "./session";

/** Page guards (every portal page calls one: server-side session + role check). */
export const requireAdmin = (path: string) => requireRole("ADMIN", "admin", path);
export const requireStaff = (path: string) => requireRole("STAFF", "staff", path);

/** One time block of a class: weekday (0 = Sunday … 6 = Saturday), "16:30" times, room. */
export type ClassSlot = { id: string; day: number; startTime: string; endTime: string; room: string | null };
export type ClassInfo = {
  grade: Grade;
  courseId: string;
  subject: string;
  key: string;
  label: string;
  courseName: string;
  studentCount: number;
  slots: ClassSlot[];
};
export type CourseLite = {
  id: string;
  name: string;
  category: string;
  grades: Grade[];
  boards: Board[];
  learningMode: LearningMode;
  pricing: CoursePricing;
  subjects: string[];
  /** Subjects for each grade the course covers, e.g. { LKG: ["English", "Maths"] }. */
  gradeSubjects: Partial<Record<Grade, string[]>>;
  monthlyFee: number;
  isMandatory: boolean;
  published: boolean;
};
export type Meta = {
  courses: CourseLite[];
  competitions: { id: string; name: string; grades: Grade[]; date: string }[];
  classes: ClassInfo[];
  /** A teacher's attendance groups: grade and course, with the teacher's students in it (empty for admin). */
  attendanceClasses: { grade: Grade; courseId: string; studentCount: number }[];
  settings: { instituteName: string; attendanceDeadline: string; attendanceThreshold: number };
};

/** Courses, the actor's classes and display settings (once per request). */
export const getMeta = cache((portal: "admin" | "staff") => api<Meta>("/v1/meta", portal));

/** Finds a class from a "GRADE_9.<courseId>.<subject>" key (falls back to the first class). */
export function pickClass(classes: ClassInfo[], key: string | undefined) {
  return classes.find((c) => c.key === key) ?? classes[0] ?? null;
}

/**
 * The lists a teacher takes attendance on. Attendance is kept per course (the students a course
 * enrols), so each subject class maps to the courses that teach it for its grade. A CBSE and a State
 * board course that both teach Grade 10 English give two attendance lists, not one list per subject.
 */
/**
 * The attendance tabs: one per grade and course, with the number of students the teacher marks in it. The backend
 * computes both from the students named to the teacher, so a tab only appears when there is someone to mark.
 */
export function attendanceClasses(meta: Meta): ClassInfo[] {
  const out: ClassInfo[] = [];
  for (const g of meta.attendanceClasses) {
    const course = meta.courses.find((x) => x.id === g.courseId);
    if (!course) continue;
    out.push({ grade: g.grade, courseId: g.courseId, subject: "", key: `${g.grade}.${g.courseId}.`, label: courseTitle(course, g.grade), courseName: course.name, studentCount: g.studentCount, slots: [] });
  }
  return out.sort((a, b) => gradeNumber(b.grade) - gradeNumber(a.grade) || a.label.localeCompare(b.label));
}

export const classQuery = (c: Pick<ClassInfo, "grade" | "courseId" | "subject">) =>
  `grade=${c.grade}&courseId=${c.courseId}&subject=${encodeURIComponent(c.subject)}`;

export type ClassOpt = { key: string; grade: Grade; courseId: string; subject: string; label: string; short: string; studentCount: number };

/**
 * Classes the actor can pick. Staff: their assigned classes. Admin: every course × grade,
 * split into subjects (Maths & Science → Maths, Science), optionally from a minimum grade.
 */
export function classOptions(meta: Meta, portal: "admin" | "staff", minGrade = -99): ClassOpt[] {
  const num = (g: Grade) => (g === "PRE_KG" ? -2 : g === "LKG" ? -1 : g === "UKG" ? 0 : Number(g.slice(6)));
  const label = (g: Grade) => (g === "PRE_KG" ? "Pre-KG" : g.startsWith("GRADE_") ? `Grade ${g.slice(6)}` : g);
  const out: ClassOpt[] =
    portal === "staff"
      ? // A teacher's class is only the students named to them for it, so a class with none is not offered.
        meta.classes
          .filter((c) => c.studentCount > 0)
          .map((c) => ({ key: c.key, grade: c.grade, courseId: c.courseId, subject: c.subject, label: c.label, short: c.subject || c.courseName, studentCount: c.studentCount }))
      : teachingView(meta.courses).flatMap((c) =>
          // Each subject of a grade appears once (teachingView), so CBSE and State board share one class.
          c.grades.flatMap((g) =>
            (subjectsFor(c, g).length ? subjectsFor(c, g) : [""]).map((s) => ({ key: `${g}.${c.id}.${s}`, grade: g, courseId: c.id, subject: s, label: `${label(g)} · ${s || courseLabel(c)}`, short: s || courseLabel(c), studentCount: 0 })),
          ),
        );
  return out.filter((c) => num(c.grade) >= minGrade).sort((a, b) => num(b.grade) - num(a.grade) || a.short.localeCompare(b.short));
}

/** Resolves ?grade= / ?class= against the options (grade wins over a stale class). */
export function pickFromParams(opts: ClassOpt[], gradeParam: string, classParam: string) {
  const grades = [...new Set(opts.map((c) => c.grade))];
  const fromKey = opts.find((c) => c.key === classParam);
  const grade = (grades.includes(gradeParam as Grade) ? gradeParam : (fromKey?.grade ?? (grades.includes("GRADE_9") ? "GRADE_9" : grades[0]))) as Grade | undefined;
  const inGrade = opts.filter((c) => c.grade === grade);
  const cls = fromKey && fromKey.grade === grade ? fromKey : inGrade[0];
  return { grades, grade, inGrade, cls };
}
