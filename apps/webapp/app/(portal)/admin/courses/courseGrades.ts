import { boardsLabel, formatINR, GRADES, type Grade } from "@dd/shared/domain";
import type { CourseRow } from "./CourseForm";

/** A course as the admin Courses page gets it from the backend (`GET /v1/courses`). */
export type AdminCourse = CourseRow & { students: number; archived: boolean; studentsByGrade: Record<string, number> };

/** One fee line under a grade: the course it comes from and how it is charged. */
export type GradeLine = { id: string; title: string; amount: string; note: string; rank: number };

/**
 * Everything the admin needs for one grade. Tuition (group, per subject, one-to-one) and the separate
 * Olympiad & Spell Bee course are kept apart, so an Olympiad fee never reads as tuition.
 */
export type GradeCard = {
  grade: Grade;
  enrolments: number;
  subjects: string[];
  tuition: GradeLine[];
  olympiad: GradeLine | null;
};

const BOARD_TITLE: Record<string, string> = { CBSE: "CBSE", STATE_BOARD: "State board" };

/** A fee line for one course in one grade. A fee is per month or per hour; per-subject fees say so. */
function lineFor(c: AdminCourse): GradeLine {
  if (c.category === "OLYMPIAD")
    return { id: c.id, title: "Olympiad & Spell Bee", amount: `${formatINR(c.monthlyFee)} / month`, note: boardsLabel(c.boards as never), rank: 3 };
  if (c.pricing === "PER_HOUR")
    return { id: c.id, title: "One-to-one", amount: `${formatINR(c.monthlyFee)} / hour`, note: "Charged per subject, any board", rank: 4 };
  if (c.pricing === "PER_SUBJECT") {
    const board = c.boards.length === 1 ? (BOARD_TITLE[c.boards[0]!] ?? c.boards[0]!) : "Any board";
    return { id: c.id, title: `Subjects · ${board}`, amount: `${formatINR(c.monthlyFee)} / month`, note: "For each subject", rank: 2 };
  }
  return { id: c.id, title: "Group tuition", amount: `${formatINR(c.monthlyFee)} / month`, note: boardsLabel(c.boards as never), rank: 1 };
}

/** One card per grade, in grade order. Archived and hidden courses are left out (the By course view lists them). */
export function gradeCards(rows: AdminCourse[]): GradeCard[] {
  const live = rows.filter((c) => !c.archived && c.published);
  return GRADES.map((grade) => {
    const offered = live.filter((c) => c.grades.includes(grade));
    const subjects = [...new Set(offered.flatMap((c) => c.gradeSubjects[grade] ?? []))];
    const lines = offered.map((c) => ({ course: c, line: lineFor(c) }));
    const tuition = lines
      .filter((x) => x.course.category !== "OLYMPIAD")
      .map((x) => x.line)
      .sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title));
    const olympiad = lines.find((x) => x.course.category === "OLYMPIAD")?.line ?? null;
    const enrolments = offered.reduce((n, c) => n + (c.studentsByGrade[grade] ?? 0), 0);
    return { grade, enrolments, subjects, tuition, olympiad };
  });
}
