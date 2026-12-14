import "server-only";
import type { Board, Grade } from "@dd/shared/domain";
import { backend } from "./backend";
import type { CourseBand, GradeFee } from "@/components/content/CourseBands";

/**
 * The website's Courses page, with its three grade bands, built from the same public courses the
 * website reads (apps/website/lib/courses.ts getFeeBands). The admin view shows exactly these.
 */

export type PublicCourse = {
  id: string;
  name: string;
  category: string;
  grades: Grade[];
  boards: Board[];
  learningMode: string;
  pricing: string;
  monthlyFee: number;
  isMandatory: boolean;
  subjects: string[];
  gradeSubjects: Partial<Record<Grade, string[]>>;
};

/** The bands and their copy, as on the website (apps/website/content/grade-fees.ts). */
const BAND_META: { id: CourseBand["id"]; tab: string; eyebrow: string; heading: string; note?: string; grades: Grade[] }[] = [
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

export async function getCourseBands(): Promise<CourseBand[]> {
  const res = await backend<{ rows: PublicCourse[] }>("/v1/public/courses");
  const courses = res.ok ? (res.data.rows ?? []) : [];
  return BAND_META.map(({ grades, ...band }) => ({
    ...band,
    oneToOneHourly: hourlyFor(courses, grades),
    grades: grades.map((g) => gradeFeeFor(courses, g)).filter((x): x is GradeFee => x !== null),
  }));
}

/** The one-to-one rate of the first 1-to-1 course that covers the band's grades. */
function hourlyFor(courses: PublicCourse[], grades: Grade[]): number | null {
  const row = courses.find((c) => c.pricing === "PER_HOUR" && c.grades.some((g) => grades.includes(g)));
  return row ? row.monthlyFee : null;
}

function gradeFeeFor(courses: PublicCourse[], grade: Grade): GradeFee | null {
  const rows = courses.filter((c) => c.grades.includes(grade));
  const subjects = rows.map((c) => c.gradeSubjects?.[grade] ?? []).find((list) => list.length > 0) ?? [];

  const olympiadRow = rows.find((c) => c.category === "OLYMPIAD");
  const olympiad = olympiadRow ? { monthly: olympiadRow.monthlyFee, subjects: olympiadRow.gradeSubjects?.[grade] ?? [] } : undefined;

  // A flat "Other" course is the separate "All subjects" box, not the tuition fee.
  const allRow = rows.find((c) => c.category === "OTHER" && c.pricing === "FLAT");
  const allSubjects = allRow ? { monthly: allRow.monthlyFee } : undefined;

  const tuitionRows = rows.filter((c) => c.category !== "OLYMPIAD" && c.category !== "OTHER" && c.pricing !== "PER_HOUR");
  const flat = tuitionRows.find((c) => c.pricing === "FLAT");
  const perSubject = tuitionRows.filter((c) => c.pricing === "PER_SUBJECT");
  const boardRow = (board: Board) => perSubject.find((c) => c.boards.length === 0 || c.boards.includes(board));
  const cbseRow = boardRow("CBSE");
  const stateRow = boardRow("STATE_BOARD");

  const tuition: GradeFee["tuition"] = flat
    ? { kind: "any4", monthly: flat.monthlyFee }
    : perSubject.length
      ? { kind: "perSubject", cbse: cbseRow?.monthlyFee ?? null, stateBoard: stateRow?.monthlyFee ?? null }
      : undefined;

  // The course behind each fee line, so the admin can edit it from the website's Courses screen.
  const ids = {
    any4: flat?.id,
    cbse: cbseRow?.id,
    stateBoard: stateRow?.id,
    allSubjects: allRow?.id,
    olympiad: olympiadRow?.id,
  };

  if (!tuition && !olympiad && !allSubjects) return null;
  return { grade, tuition, subjects, olympiad, allSubjects, ids };
}
