import type { Grade } from "@dd/shared/domain";

/**
 * Types and copy for the grade-wise fees on the Courses page. The subjects and fees are not
 * stored here: they come from the backend's courses (lib/courses.ts getFeeBands), so a change
 * made in the admin portal shows on the website.
 */

export type FeeBandId = "foundation" | "9-10" | "11-12";

export type GradeFee = {
  grade: Grade;
  /**
   * any4: one flat monthly fee covers any 4 of the grade's subjects.
   * perSubject: a monthly fee for each subject, by board. A board with no course shows a dash.
   */
  tuition?: { kind: "any4"; monthly: number } | { kind: "perSubject"; cbse: number | null; stateBoard: number | null };
  subjects: string[];
  /** The separate Olympiad & Spell Bee course, when the grade has one. */
  olympiad?: { monthly: number; subjects: string[] };
  /** A separate flat "All subjects" course, when the grade has one (a flat course in the "Other" category). */
  allSubjects?: { monthly: number };
};

export type FeeBand = {
  id: FeeBandId;
  tab: string;
  eyebrow: string;
  heading: string;
  note?: string;
  /** One-to-one is charged per hour, per subject, for any board. Null when no 1-to-1 course covers the band. */
  oneToOneHourly: number | null;
  grades: GradeFee[];
};

/** The bands and their static copy. The grades in each band decide which courses are shown. */
export const FEE_BAND_META: { id: FeeBandId; tab: string; eyebrow: string; heading: string; note?: string; grades: Grade[] }[] = [
  {
    id: "foundation",
    tab: "LKG – 8",
    eyebrow: "Foundation",
    heading: "LKG to Grade 8",
    grades: ["LKG", "UKG", "GRADE_1", "GRADE_2", "GRADE_3", "GRADE_4", "GRADE_5", "GRADE_6", "GRADE_7", "GRADE_8"],
  },
  {
    id: "9-10",
    tab: "Grades 9 - 10",
    eyebrow: "Board years",
    heading: "Grades 9 to 10",
    note: "Maths and Science tuition is mandatory and enabled by default.",
    grades: ["GRADE_9", "GRADE_10"],
  },
  {
    id: "11-12",
    tab: "Grades 11 - 12",
    eyebrow: "Higher secondary",
    heading: "Grades 11 to 12",
    note: "Pick the subjects for your child’s stream — Science or Commerce.",
    grades: ["GRADE_11", "GRADE_12"],
  },
];
