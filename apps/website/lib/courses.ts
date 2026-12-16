import {
  type Board,
  boardsLabel,
  type CoursePricing,
  formatINR,
  GRADES,
  type Grade,
  gradeLabel,
  gradeNumber,
  type LearningMode,
  learningModeLabel,
} from "@dd/shared/domain";
import type { CourseCard, CourseIcon, GradeBand, Tone } from "@/content/courses";
import { FEE_BAND_META, type FeeBand, type GradeFee } from "@/content/grade-fees";

/**
 * Courses for the public site, from the backend (`GET /v1/public/courses`). The admin manages
 * them in the portal; the website groups them into the three grade bands. A course named
 * "Family · detail" (the price-list names) becomes one card per family, with its grades and
 * fees combined. When the backend can't be reached the page shows no courses: nothing is made up.
 */

export type PublicCourse = {
  id: string;
  name: string;
  category: string;
  grades: Grade[];
  boards: Board[];
  learningMode: LearningMode;
  pricing: CoursePricing;
  monthlyFee: number;
  isMandatory: boolean;
  subjects: string[];
  /** Subjects for each grade the course covers, e.g. { LKG: ["English", "Maths"] }. */
  gradeSubjects: Partial<Record<Grade, string[]>>;
};

const BANDS: { id: GradeBand["id"]; tab: string; eyebrow: string; heading: string; note: string; grades: Grade[] }[] = [
  {
    id: "foundation",
    tab: "Pre-KG – 8",
    eyebrow: "Foundation",
    heading: "Pre-KG to Grade 8",
    note: "Phonics is offered from Pre-KG to Grade 2.",
    grades: GRADES.filter((g) => gradeNumber(g) <= 8),
  },
  {
    id: "9-10",
    tab: "Grades 9 - 10",
    eyebrow: "Board years",
    heading: "Grades 9 to 10",
    note: "Maths and Science tuition is mandatory and enabled by default.",
    grades: GRADES.filter((g) => gradeNumber(g) === 9 || gradeNumber(g) === 10),
  },
  {
    id: "11-12",
    tab: "Grades 11 - 12",
    eyebrow: "Higher secondary",
    heading: "Grades 11 to 12",
    note: "Pick the subjects for your child’s stream — Science or Commerce.",
    grades: GRADES.filter((g) => gradeNumber(g) >= 11),
  },
];

const TONES: Tone[] = ["brand", "ink", "sun", "sage"];

export async function getPublicCourses(): Promise<PublicCourse[]> {
  const backend = process.env.BACKEND_API_URL;
  if (!backend) return [];
  try {
    // No cache: an admin's course change shows on the next page load.
    const res = await fetch(new URL("/v1/public/courses", backend), { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    const body = (await res.json()) as { rows?: PublicCourse[] };
    return body.rows ?? [];
  } catch {
    return [];
  }
}

/** The three grade bands with their course cards, in the order of the Courses page. */
export async function getGradeBands(): Promise<GradeBand[]> {
  const courses = await getPublicCourses();
  return BANDS.map(({ grades, ...band }) => ({ ...band, courses: cardsFor(courses, grades) }));
}

/**
 * The Courses page: each band's grades with the subjects and fees the backend holds for them.
 * A grade with no published course is left out of its band.
 */
export async function getFeeBands(): Promise<FeeBand[]> {
  const courses = await getPublicCourses();
  return FEE_BAND_META.map(({ grades, ...band }) => ({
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
  const boardFee = (board: Board) => perSubject.find((c) => c.boards.length === 0 || c.boards.includes(board))?.monthlyFee ?? null;

  const tuition: GradeFee["tuition"] = flat
    ? { kind: "any4", monthly: flat.monthlyFee }
    : perSubject.length
      ? { kind: "perSubject", cbse: boardFee("CBSE"), stateBoard: boardFee("STATE_BOARD") }
      : undefined;

  if (!tuition && !olympiad && !allSubjects) return null;
  return { grade, tuition, subjects, olympiad, allSubjects };
}

/**
 * The home page shows one card per family of courses. A family is decided by the course's category
 * and fee type, never by its name, so renaming a course never changes the home page.
 */
type Family = "olympiad" | "tuition" | "subject" | "hourly";
const FAMILY_ORDER: Family[] = ["olympiad", "tuition", "subject", "hourly"];
const FAMILY_TITLE: Record<Family, string> = {
  olympiad: "Olympiad & Spell Bee",
  tuition: "Regular Tuition (Any 4 Subjects)",
  subject: "Per Subject",
  hourly: "Per Subject (Per Hour)",
};
const familyOf = (c: PublicCourse): Family => {
  if (c.category === "OLYMPIAD") return "olympiad";
  if (c.pricing === "PER_HOUR") return "hourly";
  if (c.pricing === "PER_SUBJECT") return "subject";
  return "tuition";
};
/** Short tags on the home cards. Kept as they were, so the home page looks the same. */
const HOME_TAG: Record<"PER_SUBJECT" | "PER_HOUR", string> = { PER_SUBJECT: "Per subject", PER_HOUR: "Per hour" };

/** "Grade 6 to Grade 10", or a list when the grades have gaps. */
function gradeSpan(grades: Grade[]): string {
  if (grades.length <= 1) return grades[0] ? gradeLabel(grades[0]) : "";
  const contiguous = grades.every((g, i) => i === 0 || gradeNumber(g) === gradeNumber(grades[i - 1]!) + 1);
  return contiguous ? `${gradeLabel(grades[0]!)} to ${gradeLabel(grades[grades.length - 1]!)}` : grades.map(gradeLabel).join(", ");
}

function cardsFor(courses: PublicCourse[], bandGrades: Grade[]): CourseCard[] {
  const families = new Map<Family, PublicCourse[]>();
  for (const c of courses) {
    if (!c.grades.some((g) => bandGrades.includes(g))) continue;
    const key = familyOf(c);
    families.set(key, [...(families.get(key) ?? []), c]);
  }

  return FAMILY_ORDER.filter((f) => families.has(f)).map((family, i) => {
    const rows = families.get(family)!;
    const title = FAMILY_TITLE[family];
    const grades = [...new Set(rows.flatMap((r) => r.grades.filter((g) => bandGrades.includes(g))))].sort((a, b) => gradeNumber(a) - gradeNumber(b));
    const fees = rows.map((r) => r.monthlyFee);
    const min = Math.min(...fees);
    const max = Math.max(...fees);
    const perSubject = rows.some((r) => r.pricing === "PER_SUBJECT");
    const perHour = rows.some((r) => r.pricing === "PER_HOUR");
    const fee = min === max ? formatINR(min) : `${formatINR(min)} – ${formatINR(max)}`;
    const anyBoard = rows.some((r) => r.boards.length === 0);
    const boards = [...new Set(rows.flatMap((r) => r.boards))];
    const oneOnOne = rows.some((r) => r.learningMode === "ONE_ON_ONE");
    const olympiad = rows.some((r) => r.category === "OLYMPIAD");

    const icon: CourseIcon = olympiad ? "trophy" : rows[0]?.category === "SUBJECT" ? "cap" : "book";
    const tags = [
      ...(olympiad ? ["Competition"] : []),
      anyBoard ? "Any board" : boardsLabel(boards),
      learningModeLabel(oneOnOne ? "ONE_ON_ONE" : "GROUP"),
      ...(perSubject ? [HOME_TAG.PER_SUBJECT] : []),
      ...(perHour ? [HOME_TAG.PER_HOUR] : []),
    ].slice(0, 3);

    return {
      title,
      description: `${gradeSpan(grades)} · ${fee}${perHour ? " per subject an hour" : perSubject ? " per subject a month" : " a month"}`,
      tone: TONES[i % TONES.length]!,
      icon,
      tags,
    };
  });
}
