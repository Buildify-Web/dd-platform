import { courseClassName, courseSpanTitle, courseTitle, isGrade, type Grade } from "@dd/shared/domain";

/**
 * The subjects a course has in one grade, from its per-grade list. A course with no list for the
 * grade (Olympiad, one-to-one) has none. Plain module, so client and server components can both use it.
 */
export function subjectsFor(c: { gradeSubjects: Partial<Record<Grade, string[]>> }, grade: Grade): string[] {
  return c.gradeSubjects[grade] ?? [];
}

/**
 * The name a course takes where it stands in for a subject (a course with no subject list in the
 * grade): "Olympiad & Spell Bee", "One-to-one (hourly)", or the course's own name for anything else.
 */
export const courseLabel = (c: { name: string; category: string; pricing: string }): string => courseClassName(c as Parameters<typeof courseClassName>[0]);

/**
 * A course as a dropdown option, in the GRADE · SUBJECT · FULL-TIME/HOURLY form: "Grade 10 · CBSE · Full-time"
 * when a grade is chosen, otherwise the grades it covers: "LKG – Grade 10 · One-to-one · Hourly".
 */
export const courseOptionLabel = (c: Parameters<typeof courseSpanTitle>[0], grade?: string | null): string =>
  isGrade(grade) ? courseTitle(c, grade) : courseSpanTitle(c);
