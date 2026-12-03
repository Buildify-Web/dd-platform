import { type Board, type CoursePricing, GRADES, type Grade, isOlympiadSubject, type LearningMode, GRADE_SUBJECTS_OFFERED, tuitionSubjectsOfGrade } from "@dd/shared/domain";
import type { CourseCategory } from "@dd/db";

/**
 * The institute's course price list ("Course Details" sheet, 23 rows). Each row becomes one
 * Course with sourceKey "PL-<row number>", so the import creates it once and never duplicates it.
 * Fees are whole rupees per month, as listed. Admins can edit a course afterwards; the import
 * never overwrites an existing course.
 */

/** Which kind of price-list row a course is, used to pick the course for a student. */
export type PriceFamily = "olympiad" | "tuition" | "subject" | "hourly";

export type PriceRow = {
  key: string;
  family: PriceFamily;
  name: string;
  category: CourseCategory;
  learningMode: LearningMode;
  pricing: CoursePricing;
  grades: Grade[];
  /** Empty = any board. */
  boards: Board[];
  monthlyFee: number;
  /** Shown in the import report, for values to confirm with the client. */
  note?: string;
};

/** Grades from `from` to `to` inclusive, in the order of GRADES. */
export const gradesBetween = (from: Grade, to: Grade): Grade[] => GRADES.slice(GRADES.indexOf(from), GRADES.indexOf(to) + 1);

const BOTH: Board[] = ["CBSE", "STATE_BOARD"];

/**
 * Subjects offered in each grade (the institute's grade-wise subject list). Tuition courses carry
 * the list for their grades in `gradeSubjects`, so the website shows each grade's subjects with its
 * fee. Olympiad and 1-to-1 courses have no list.
 */
/** The grade-wise tuition subject lists, from the institute's grade list in @dd/shared (no Olympiad subjects). */
export const GRADE_SUBJECTS: Partial<Record<Grade, string[]>> = Object.fromEntries(
  (Object.keys(GRADE_SUBJECTS_OFFERED) as Grade[]).map((g) => [g, tuitionSubjectsOfGrade(g)]),
);

/** The subject list per grade for a price-list row. Only group tuition and per-subject rows have one. */
export function gradeSubjectsFor(row: Pick<PriceRow, "family" | "grades">): Partial<Record<Grade, string[]>> {
  if (row.family !== "tuition" && row.family !== "subject") return {};
  return Object.fromEntries(row.grades.filter((g) => GRADE_SUBJECTS[g]).map((g) => [g, GRADE_SUBJECTS[g]!]));
}

/** The flat subject names a course covers, from its per-grade lists (kept in `Course.subjects`). */
export function subjectsOf(gradeSubjects: Partial<Record<string, string[]>>): string[] {
  return [...new Set(Object.values(gradeSubjects).flatMap((s) => s ?? []))];
}

export const PRICE_LIST: PriceRow[] = [
  { key: "PL-01", family: "olympiad", name: "Pre-KG to Grade 5 · Olympiad & Spell Bee", category: "OLYMPIAD", learningMode: "GROUP", pricing: "FLAT", grades: gradesBetween("PRE_KG", "GRADE_5"), boards: BOTH, monthlyFee: 2300 },
  { key: "PL-02", family: "olympiad", name: "Grades 6 to 8 · Olympiad & Spell Bee", category: "OLYMPIAD", learningMode: "GROUP", pricing: "FLAT", grades: gradesBetween("GRADE_6", "GRADE_8"), boards: BOTH, monthlyFee: 2000 },
  { key: "PL-03", family: "tuition", name: "LKG, UKG & Grade 1 · Group tuition", category: "TUITION", learningMode: "GROUP", pricing: "FLAT", grades: ["LKG", "UKG", "GRADE_1"], boards: BOTH, monthlyFee: 500 },
  { key: "PL-04", family: "tuition", name: "Grade 2 · Group tuition", category: "TUITION", learningMode: "GROUP", pricing: "FLAT", grades: ["GRADE_2"], boards: BOTH, monthlyFee: 800 },
  { key: "PL-05", family: "tuition", name: "Grade 3 · Group tuition", category: "TUITION", learningMode: "GROUP", pricing: "FLAT", grades: ["GRADE_3"], boards: BOTH, monthlyFee: 1000 },
  { key: "PL-06", family: "tuition", name: "Grade 4 · Group tuition", category: "TUITION", learningMode: "GROUP", pricing: "FLAT", grades: ["GRADE_4"], boards: BOTH, monthlyFee: 1200 },
  { key: "PL-07", family: "tuition", name: "Grade 5 · Group tuition", category: "TUITION", learningMode: "GROUP", pricing: "FLAT", grades: ["GRADE_5"], boards: BOTH, monthlyFee: 1500 },
  // Per subject, CBSE (rows 8–12) and State board (rows 13–17): Grades 6–8 are tuition, 9–10 are subjects.
  ...([6, 7, 8, 9, 10] as const).map((g, i) => ({
    key: `PL-${String(8 + i).padStart(2, "0")}`,
    family: "subject" as const,
    name: `Grade ${g} · CBSE subjects`,
    category: g <= 8 ? ("TUITION" as const) : ("SUBJECT" as const),
    learningMode: "GROUP" as const,
    pricing: "PER_SUBJECT" as const,
    grades: [`GRADE_${g}`] as Grade[],
    boards: ["CBSE"] as Board[],
    monthlyFee: [600, 700, 800, 900, 1000][i]!,
  })),
  ...([6, 7, 8, 9, 10] as const).map((g, i) => ({
    key: `PL-${String(13 + i).padStart(2, "0")}`,
    family: "subject" as const,
    name: `Grade ${g} · State board subjects`,
    category: g <= 8 ? ("TUITION" as const) : ("SUBJECT" as const),
    learningMode: "GROUP" as const,
    pricing: "PER_SUBJECT" as const,
    grades: [`GRADE_${g}`] as Grade[],
    boards: ["STATE_BOARD"] as Board[],
    monthlyFee: [400, 500, 600, 700, 800][i]!,
  })),
  { key: "PL-18", family: "subject", name: "Grade 11 · CBSE subjects", category: "SUBJECT", learningMode: "GROUP", pricing: "PER_SUBJECT", grades: ["GRADE_11"], boards: ["CBSE"], monthlyFee: 1150 },
  { key: "PL-19", family: "subject", name: "Grade 12 · CBSE subjects", category: "SUBJECT", learningMode: "GROUP", pricing: "PER_SUBJECT", grades: ["GRADE_12"], boards: ["CBSE"], monthlyFee: 1250 },
  { key: "PL-20", family: "subject", name: "Grade 11 · State board subjects", category: "SUBJECT", learningMode: "GROUP", pricing: "PER_SUBJECT", grades: ["GRADE_11"], boards: ["STATE_BOARD"], monthlyFee: 900 },
  {
    key: "PL-21",
    family: "subject",
    name: "Grade 12 · State board subjects",
    category: "SUBJECT",
    learningMode: "GROUP",
    pricing: "PER_SUBJECT",
    grades: ["GRADE_12"],
    boards: ["STATE_BOARD"],
    monthlyFee: 100,
    note: "The price list says ₹100 per subject for State board Grade 12. Every other grade is ₹400 or more. Confirm the amount.",
  },
  {
    key: "PL-22",
    family: "hourly",
    name: "One-to-one · Hourly",
    category: "OTHER",
    learningMode: "ONE_ON_ONE",
    pricing: "PER_HOUR",
    grades: gradesBetween("LKG", "GRADE_10"),
    boards: [],
    monthlyFee: 500,
    note: "Charged per hour, per subject. The sheet column is headed 'Fees Per Month'; the amount is the rate per hour. Hours come from each student's subjects.",
  },
  {
    key: "PL-23",
    family: "hourly",
    name: "One-to-one · Hourly",
    category: "SUBJECT",
    learningMode: "ONE_ON_ONE",
    pricing: "PER_HOUR",
    grades: ["GRADE_11", "GRADE_12"],
    boards: [],
    monthlyFee: 600,
    note: "Charged per hour, per subject, at the rate in the sheet (see PL-22).",
  },
];

export const priceRowByKey = (key: string) => PRICE_LIST.find((r) => r.key === key);

/**
 * Boards the price list doesn't cover, priced as the board named here. Each one is reported
 * so the client can confirm it. NIOS is priced as CBSE, as the nearest school board.
 */
export const PRICED_AS: Partial<Record<Board, Board>> = { NIOS: "CBSE" };

/** Regular tuition is "any 4 subjects" for one flat fee. More subjects than this are reported. */
export const TUITION_SUBJECTS_INCLUDED = 4;

/**
 * The price-list courses a student is enrolled in, from their grade, board, class type and the
 * subjects they take. Academic subjects bill the tuition / per-subject / hourly course. Olympiad
 * or Spell Bee adds the olympiad course. Hourly (1-to-1) courses bill hours, which the sheet
 * doesn't give, so they start at 0 hours: the admin enters them on the student's Subjects tab.
 * Returns the course keys, the units to bill (subjects or hours), and any problem to check.
 */
export function coursesForStudent(s: { grade: Grade; board: Board | null; learningMode: LearningMode; subjects: string[] }): {
  enrolments: { key: string; units: number }[];
  issues: string[];
} {
  const academic = s.subjects.filter((x) => !isOlympiadSubject(x));
  const olympiad = s.subjects.some(isOlympiadSubject);
  const enrolments: { key: string; units: number }[] = [];
  const issues: string[] = [];
  const label = `${s.grade} · ${s.board ?? "no board"} · ${s.learningMode === "ONE_ON_ONE" ? "1-to-1" : "group"}`;

  const priced = s.board ? (PRICED_AS[s.board] ?? s.board) : null;
  if (s.board && priced !== s.board) issues.push(`${s.board} isn't in the price list. Priced as ${priced} (${label}). Confirm.`);
  const boardOk = (r: PriceRow) => r.boards.length === 0 || (priced !== null && r.boards.includes(priced));
  const fits = (r: PriceRow) => r.grades.includes(s.grade) && boardOk(r);

  const pick = (rows: PriceRow[], what: string) => {
    if (rows.length === 1) return rows[0]!;
    issues.push(`No price-list course for ${what} (${label}). Enrol manually.`);
    return undefined;
  };

  if (s.learningMode === "ONE_ON_ONE") {
    if (academic.length) {
      const row = pick(PRICE_LIST.filter((r) => r.family === "hourly" && fits(r)), "1-to-1 tuition");
      // Hours are per subject and not on the sheet: the course starts with 0 hours.
      if (row) {
        enrolments.push({ key: row.key, units: 0 });
        issues.push(`1-to-1 student: hours per subject aren't on the sheet, so nothing is billed yet. Enter the hours on the Subjects tab.`);
      }
    }
  } else if (academic.length) {
    const rows = PRICE_LIST.filter((r) => (r.family === "tuition" || r.family === "subject") && fits(r));
    const row = pick(rows, "group tuition");
    if (row) {
      enrolments.push({ key: row.key, units: row.pricing === "PER_SUBJECT" ? academic.length : 1 });
      if (row.family === "tuition" && academic.length > TUITION_SUBJECTS_INCLUDED)
        issues.push(`Takes ${academic.length} subjects. The flat Regular Tuition fee covers any ${TUITION_SUBJECTS_INCLUDED} (${label}). Confirm the fee.`);
    }
  }

  if (olympiad) {
    const row = pick(PRICE_LIST.filter((r) => r.family === "olympiad" && fits(r)), "Olympiad & Spell Bee");
    if (row) enrolments.push({ key: row.key, units: 1 });
    if (s.learningMode === "ONE_ON_ONE")
      issues.push(`1-to-1 student taking Olympiad. The price list has no 1-to-1 Olympiad fee, so the group Olympiad course is used. Confirm.`);
  }

  if (!academic.length && !olympiad) issues.push(`Takes no subjects (${label}).`);
  return { enrolments, issues };
}
