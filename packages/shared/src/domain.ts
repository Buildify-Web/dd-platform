import * as z from "zod";

/**
 * Domain rules shared by the backend and the webapp (scope §4–5). Change a rule here only,
 * so both sides validate identically. Labels are what the UI shows.
 */

// ───────────────────────────── Grades ─────────────────────────────

export const GRADES = [
  "PRE_KG",
  "LKG",
  "UKG",
  "GRADE_1",
  "GRADE_2",
  "GRADE_3",
  "GRADE_4",
  "GRADE_5",
  "GRADE_6",
  "GRADE_7",
  "GRADE_8",
  "GRADE_9",
  "GRADE_10",
  "GRADE_11",
  "GRADE_12",
] as const;
export type Grade = (typeof GRADES)[number];

/** Pre-KG = -2, LKG = -1, UKG = 0, Grade n = n. */
export const gradeNumber = (g: Grade): number => (g === "PRE_KG" ? -2 : g === "LKG" ? -1 : g === "UKG" ? 0 : Number(g.slice(6)));

export const gradeLabel = (g: Grade): string =>
  g === "PRE_KG" ? "Pre-KG" : g === "LKG" ? "LKG" : g === "UKG" ? "UKG" : `Grade ${g.slice(6)}`;

/** "16:30" → "4:30 PM". Times are stored as 24-hour HH:MM (IST). */
export const clockLabel = (hhmm: string): string => {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/** "Gr 9", "UKG": compact labels for charts and chips. */
export const gradeShort = (g: Grade): string => (g.startsWith("GRADE_") ? `Gr ${g.slice(6)}` : gradeLabel(g));

export const isGrade = (v: unknown): v is Grade => typeof v === "string" && (GRADES as readonly string[]).includes(v);

/**
 * Attendance sessions. Up to Grade 8 there is one entry per day; Grade 9+ has morning and
 * evening sessions (scope §5; Grade 8 is grouped with "below Grade 8": confirm with client).
 */
export const ATTENDANCE_SESSIONS = ["DAY", "MORNING", "EVENING"] as const;
export type AttendanceSession = (typeof ATTENDANCE_SESSIONS)[number];
export const hasTwoSessions = (g: Grade) => gradeNumber(g) >= 9;
export const sessionsForGrade = (g: Grade): AttendanceSession[] => (hasTwoSessions(g) ? ["MORNING", "EVENING"] : ["DAY"]);
export const sessionLabel = (s: AttendanceSession) => (s === "DAY" ? "Day" : s === "MORNING" ? "Morning" : "Evening");

/** Assignments exist only for Grades 9–12. */
export const assignmentsAllowed = (g: Grade) => gradeNumber(g) >= 9;

// ───────────────────────────── Course rules ─────────────────────────────

/**
 * Course categories, used to apply the grade rules in the scope:
 *  - PHONICS only for Pre-KG–Grade 2
 *  - TUITION / OLYMPIAD / SPELL_BEE for Pre-KG–Grade 8
 *  - SUBJECT (Maths & Science, Tamil, English, Social; 11–12 streams) for Grade 9–12
 */
export const COURSE_CATEGORIES = ["TUITION", "PHONICS", "OLYMPIAD", "SPELL_BEE", "SUBJECT", "OTHER"] as const;
export type CourseCategory = (typeof COURSE_CATEGORIES)[number];
export const courseCategoryLabel: Record<CourseCategory, string> = {
  TUITION: "Regular tuition",
  PHONICS: "Phonics",
  OLYMPIAD: "Olympiad",
  SPELL_BEE: "Spell Bee",
  SUBJECT: "Subject",
  OTHER: "Other",
};

/** Grades a course of this category may be offered to. */
export function gradesAllowedFor(category: CourseCategory): Grade[] {
  switch (category) {
    case "PHONICS":
      return GRADES.filter((g) => gradeNumber(g) <= 2);
    case "TUITION":
    case "OLYMPIAD":
    case "SPELL_BEE":
      return GRADES.filter((g) => gradeNumber(g) <= 8);
    case "SUBJECT":
      return GRADES.filter((g) => gradeNumber(g) >= 9);
    default:
      return [...GRADES];
  }
}

/** Grades 9–10: "Maths & Science" is mandatory and on by default. Matched by course name. */
export const MANDATORY_COURSE_NAME = "Maths & Science";
export const isMandatoryFor = (course: { name: string; isMandatory?: boolean }, g: Grade) =>
  (course.isMandatory ?? false) && (gradeNumber(g) === 9 || gradeNumber(g) === 10);

/** Parents may deregister from a course only on days 1–10 of the month. */
export const DEREGISTRATION_LAST_DAY = 10;

// ───────────────────────────── Enumerations ─────────────────────────────

export const SESSION_TYPES = ["OFFLINE", "ONLINE"] as const;
export type SessionType = (typeof SESSION_TYPES)[number];
export const LEARNING_MODES = ["GROUP", "ONE_ON_ONE"] as const;
export type LearningMode = (typeof LEARNING_MODES)[number];
// ───────────────────────────── Boards and pricing ─────────────────────────────

export const BOARDS = ["CBSE", "STATE_BOARD", "NIOS", "IGCSE", "IB"] as const;
export type Board = (typeof BOARDS)[number];
export const boardLabel: Record<Board, string> = { CBSE: "CBSE", STATE_BOARD: "State board", NIOS: "NIOS", IGCSE: "IGCSE", IB: "IB" };
export const isBoard = (v: unknown): v is Board => typeof v === "string" && (BOARDS as readonly string[]).includes(v);
/** A course with no boards is offered for any board. */
export const boardsLabel = (boards: readonly Board[]) => (boards.length ? boards.map((b) => boardLabel[b]).join(" & ") : "Any board");

/**
 * Olympiad and Spell Bee are taken as separate subjects. They bill the olympiad course (flat), not
 * a per-subject course, so they don't count towards the subjects a student is billed for.
 */
export const isOlympiadSubject = (subject: string) => /olympiad|spell bee/i.test(subject);

/** FLAT = one monthly fee. PER_SUBJECT = monthly fee × subjects taken. */
export const COURSE_PRICINGS = ["FLAT", "PER_SUBJECT", "PER_HOUR"] as const;
export type CoursePricing = (typeof COURSE_PRICINGS)[number];
export const pricingLabel: Record<CoursePricing, string> = { FLAT: "One monthly fee", PER_SUBJECT: "Fee for each subject", PER_HOUR: "Fee per hour" };
/** Fees that depend on how much a student takes (subjects, or hours): the charge is rate × units. */
export const isUnitPriced = (p: CoursePricing) => p !== "FLAT";

export const sessionTypeLabel = (s: SessionType) => (s === "ONLINE" ? "Online" : "Offline");
export const learningModeLabel = (m: LearningMode) => (m === "ONE_ON_ONE" ? "One-on-one" : "Group");

// ───────────────────────── Subject choice on courses ─────────────────────────

/** A flat "Any 4 subjects" course covers at most this many subjects. */
export const FLAT_SUBJECT_LIMIT = 4;

/** Subject picks by course id: the subjects a student takes in each course. */
export type SubjectPicks = Record<string, string[]>;

/**
 * A course the student picks subjects from: it has a subject list for the grade and isn't hourly.
 * Courses without one (Olympiad, 1-to-1) are taken as a whole.
 */
export const hasSubjectChoice = (c: { pricing: CoursePricing; subjects: readonly string[] }) => c.pricing !== "PER_HOUR" && c.subjects.length > 0;

/** Every course in the selection: the plain course ids plus the courses that have subject picks. */
export const selectedCourseIds = (plainIds: readonly string[], picks: SubjectPicks) =>
  [...new Set([...plainIds, ...Object.keys(picks).filter((id) => (picks[id] ?? []).length > 0)])];

/**
 * Monthly fee for a selection. A per-subject course charges its fee for each subject picked; a flat
 * course charges once; hourly courses are charged per hour, so they are left out.
 */
export function monthlyFor(
  courses: readonly { id: string; pricing: CoursePricing; monthlyFee: number }[],
  selectedIds: readonly string[],
  picks: SubjectPicks,
): number {
  return courses.reduce((total, c) => {
    if (!selectedIds.includes(c.id) || c.pricing === "PER_HOUR") return total;
    // Billing counts at least one subject for a per-subject course (see billableUnits in the backend).
    const units = c.pricing === "PER_SUBJECT" ? Math.max(1, (picks[c.id] ?? []).length) : 1;
    return total + c.monthlyFee * units;
  }, 0);
}
/** One-on-one forces Online and locks it. */
export const effectiveSessionType = (mode: LearningMode, type: SessionType): SessionType => (mode === "ONE_ON_ONE" ? "ONLINE" : type);

export const ATTENDANCE_STATUSES = ["PRESENT", "ABSENT", "LEAVE", "NA"] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];
export const attendanceStatusLabel: Record<AttendanceStatus, string> = { PRESENT: "Present", ABSENT: "Absent", LEAVE: "Leave", NA: "NA" };

/** NOT_ALLOCATED: the student has no fee lines this month (for example a one-to-one course with no hours yet). */
export const FEE_STATUSES = ["PAID", "PARTIAL", "UNPAID", "NOT_ALLOCATED"] as const;
export type FeeStatus = (typeof FEE_STATUSES)[number];
export const feeStatusLabel: Record<FeeStatus, string> = { PAID: "Paid completely", PARTIAL: "Paid partially", UNPAID: "Unpaid", NOT_ALLOCATED: "No fee allocated" };
export const feeStatusShort: Record<FeeStatus, string> = { PAID: "Paid", PARTIAL: "Partial", UNPAID: "Unpaid", NOT_ALLOCATED: "No fee" };

// ───────────────────────────── Subjects per grade (the only subjects in the app) ─────────────────────────────

/**
 * The subjects Dynamic Donalds offers in each grade. This list is the only source of subject names:
 * courses, student subjects, teaching assignments and every subject picker read it. Anything else is
 * refused by the backend and not shown.
 */
export const GRADE_SUBJECTS_OFFERED: Partial<Record<Grade, readonly string[]>> = {
  LKG: ["English", "Tamil", "Maths", "Olympiad & Spell Bee"],
  UKG: ["English", "Tamil", "Hindi", "EVS", "Maths", "Olympiad & Spell Bee"],
  GRADE_1: ["English", "Tamil", "Hindi", "EVS", "Computer Science", "Maths", "Olympiad & Spell Bee"],
  GRADE_2: ["English", "Tamil", "Hindi", "EVS", "Computer Science", "Maths", "Olympiad & Spell Bee"],
  GRADE_3: ["Maths", "Maths Olympiad", "Science Olympiad", "Spell Bee"],
  GRADE_4: ["English", "Tamil", "Hindi", "Maths", "Science", "Social Science", "Computer Science", "Maths Olympiad", "Science Olympiad", "Spell Bee"],
  GRADE_5: ["English", "Tamil", "Hindi", "Maths", "Science", "Social Science", "Computer Science", "Maths Olympiad", "Science Olympiad", "Spell Bee"],
  GRADE_6: ["English", "Tamil", "Hindi", "Maths", "Science", "Social Science", "Computer Science", "Maths Olympiad", "Science Olympiad", "Spell Bee"],
  GRADE_7: ["English", "Tamil", "Hindi", "Maths", "Science", "Social Science", "Computer Science", "Maths Olympiad", "Science Olympiad", "Spell Bee"],
  GRADE_8: ["English", "Tamil", "Hindi", "Maths", "Science", "Social Science", "Computer Science", "Physics", "Chemistry"],
  GRADE_9: ["Maths", "Science", "Physics", "Chemistry", "Biology"],
  GRADE_10: ["English", "Tamil", "Maths", "Science", "Social Science"],
  GRADE_11: ["Physics", "Chemistry", "Maths"],
  GRADE_12: ["Physics", "Chemistry", "Maths"],
};

/** The Olympiad & Spell Bee subjects. They belong to the Olympiad course, which is billed as a whole. */
export const OLYMPIAD_SUBJECTS = ["Olympiad & Spell Bee", "Maths Olympiad", "Science Olympiad", "Spell Bee"] as const;

/** The subjects a grade offers, in the list's order. */
export const subjectsOfGrade = (g: Grade): string[] => [...(GRADE_SUBJECTS_OFFERED[g] ?? [])];
/** The tuition subjects a grade offers (its list without the Olympiad subjects). */
export const tuitionSubjectsOfGrade = (g: Grade): string[] => subjectsOfGrade(g).filter((s) => !(OLYMPIAD_SUBJECTS as readonly string[]).includes(s));
/** The Olympiad subjects a grade offers. */
export const olympiadSubjectsOfGrade = (g: Grade): string[] => subjectsOfGrade(g).filter((s) => (OLYMPIAD_SUBJECTS as readonly string[]).includes(s));
/** True when a grade offers this subject. */
export const isOfferedSubject = (g: Grade, subject: string): boolean => subjectsOfGrade(g).includes(subject);
/** Every subject in the list, across all grades, in first-seen order. */
export const ALL_SUBJECTS: string[] = [...new Set(Object.values(GRADE_SUBJECTS_OFFERED).flatMap((l) => [...(l ?? [])]))];

// ───────────────────────── Teaching classes: one per grade and subject ─────────────────────────

/** The part of a course the class rules read: its grades and the subject list for each grade. */
export type TeachingCourse = { id: string; grades: readonly string[]; gradeSubjects: Partial<Record<string, readonly string[]>> };

/**
 * The course a grade's subject is taught under. Courses for one grade can share a subject (CBSE and
 * State board both teach Grade 10 English), but it is one class: it is kept under the lowest course
 * id. The backend and every screen use this rule, so they always agree on a class's key.
 */
export function teachingCourseIdFor(courses: readonly TeachingCourse[], grade: string, subject: string): string | null {
  let best: string | null = null;
  for (const c of courses) {
    if (c.grades.includes(grade) && (c.gradeSubjects[grade] ?? []).includes(subject) && (best === null || c.id < best)) best = c.id;
  }
  return best;
}

/**
 * The courses as teaching sees them: each subject of a grade appears under one course only, so a
 * subject shows once per grade. A course with no subject list for a grade (Olympiad, one-to-one)
 * keeps that grade as a whole. A course left with no grades is dropped. Fees and enrolment use the
 * full course list instead, because CBSE and State board students pay different fees.
 */
export function teachingView<T extends TeachingCourse>(courses: readonly T[]): T[] {
  const out: T[] = [];
  for (const c of courses) {
    const grades: string[] = [];
    const gradeSubjects: Record<string, string[]> = {};
    for (const g of c.grades) {
      const list = c.gradeSubjects[g] ?? [];
      if (!list.length) {
        grades.push(g);
        continue;
      }
      const owned = list.filter((s) => teachingCourseIdFor(courses, g, s) === c.id);
      if (owned.length) {
        grades.push(g);
        gradeSubjects[g] = owned;
      }
    }
    if (grades.length) out.push({ ...c, grades, gradeSubjects });
  }
  return out;
}

/** The name of a course with no subject list, as a class shows it: "Olympiad & Spell Bee", "One-to-one (hourly)" or its name. */
export function courseClassName(c: { name: string; category: string; pricing: CoursePricing }): string {
  if (c.category === "OLYMPIAD") return "Olympiad & Spell Bee";
  if (c.pricing === "PER_HOUR") return "One-to-one (hourly)";
  return c.name;
}

/**
 * A course in one grade, in plain words for fees and enrolment: "Grade 10 · CBSE · Full-time",
 * "Grade 9 · One-to-one · Hourly". Full-time is a monthly course (one fee, or a fee for each subject);
 * Hourly is one-to-one, billed per hour and per subject. The subjects a student takes are listed beside it.
 */
type CourseKindInput = { name: string; category: string; pricing: CoursePricing; boards: readonly Board[] };

/** The part of a course title after the grade: "One-to-one · Hourly" or "CBSE · Full-time". */
function courseKind(c: CourseKindInput): string {
  if (c.pricing === "PER_HOUR") return "One-to-one · Hourly";
  const what =
    c.category === "OLYMPIAD" ? "Olympiad & Spell Bee" : c.pricing === "FLAT" && c.category === "TUITION" ? "Regular tuition" : c.pricing === "PER_SUBJECT" ? boardsLabel(c.boards) : c.name;
  return `${what} · Full-time`;
}

export function courseTitle(c: CourseKindInput, grade: Grade): string {
  return `${gradeLabel(grade)} · ${courseKind(c)}`;
}

/** The grades a course covers, as a range: "LKG – Grade 10", or one grade on its own. */
export function gradeSpanLabel(grades: readonly Grade[]): string {
  const ordered = GRADES.filter((g) => grades.includes(g));
  if (!ordered.length) return "";
  const first = gradeLabel(ordered[0]!);
  const last = gradeLabel(ordered[ordered.length - 1]!);
  return first === last ? first : `${first} – ${last}`;
}

/** A course when no grade is picked: "LKG – Grade 10 · One-to-one · Hourly". */
export function courseSpanTitle(c: CourseKindInput & { grades: readonly Grade[] }): string {
  return `${gradeSpanLabel(c.grades)} · ${courseKind(c)}`;
}

/** A teacher's subject: blank, or one from the list. */
export const staffSubjectSchema = z.string().trim().max(60).refine((v) => v === "" || ALL_SUBJECTS.includes(v), { error: "Choose a subject from the list." });

export const PAYMENT_METHODS = ["CASH", "GPAY", "BANK_TRANSFER"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const paymentMethodLabel: Record<PaymentMethod, string> = { CASH: "Cash at office", GPAY: "GPay", BANK_TRANSFER: "Bank transfer" };

export const AUDIT_AREAS = [
  "FEES",
  "APPROVALS",
  "ATTENDANCE",
  "MARKS",
  "COURSES",
  "PAPERS",
  "STAFF",
  "STUDENTS",
  "HOMEWORK",
  "ANNOUNCEMENTS",
  "RFID",
  "CONTENT",
  "SETTINGS",
  "ACCOUNT",
] as const;
export type AuditArea = (typeof AUDIT_AREAS)[number];
export const auditAreaLabel: Record<AuditArea, string> = {
  FEES: "Fees",
  APPROVALS: "Approvals",
  ATTENDANCE: "Attendance",
  MARKS: "Marks",
  COURSES: "Courses",
  PAPERS: "Papers",
  STAFF: "Staff",
  STUDENTS: "Students",
  HOMEWORK: "Homework",
  ANNOUNCEMENTS: "Announcements",
  RFID: "RFID",
  CONTENT: "Website",
  SETTINGS: "Settings",
  ACCOUNT: "Account",
};

export const GALLERY_ALBUMS = ["EVENTS", "COMPETITIONS", "CLASSROOM", "CAMPUS", "ACHIEVEMENTS", "CELEBRATIONS", "TEAM"] as const;
export type GalleryAlbum = (typeof GALLERY_ALBUMS)[number];
export const galleryAlbumLabel: Record<GalleryAlbum, string> = {
  EVENTS: "Events",
  COMPETITIONS: "Competitions",
  CLASSROOM: "Classroom",
  CAMPUS: "Campus",
  ACHIEVEMENTS: "Achievements",
  CELEBRATIONS: "Celebrations",
  TEAM: "Our team",
};

// ───────────────────────────── Field validation (scope §4) ─────────────────────────────

export const NAME_MAX = 100;
export const ADDRESS_MAX = 200;
export const TEXT_MAX = 500;
export const TITLE_MAX = 80;
export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
export const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
export const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;

/** Person names: ≤100, letters, "." and spaces only (no numerals). */
export const personNameSchema = z
  .string({ error: "Enter a name." })
  .trim()
  .min(1, { error: "Enter a name." })
  .max(NAME_MAX, { error: `Use at most ${NAME_MAX} characters.` })
  .regex(/^[\p{L}. ]+$/u, { error: "Letters, . and spaces only." });

/**
 * Mobile: exactly 10 digits. Overseas numbers from the roster keep "+" and the country code
 * (8–15 digits after the "+"), so they can be stored as given.
 */
export const isValidMobile = (v: string) => /^\d{10}$/.test(v) || /^\+\d{8,15}$/.test(v);
export const mobileSchema = z
  .string({ error: "Enter a mobile number." })
  .trim()
  .refine(isValidMobile, { error: "Must be 10 digits." });

export const addressSchema = z.string().trim().max(ADDRESS_MAX, { error: `Max ${ADDRESS_MAX} characters.` });
export const courseNameSchema = z.string().trim().min(1, { error: "Enter a name." }).max(NAME_MAX, { error: `Max ${NAME_MAX} characters.` });
export const longTextSchema = z.string().trim().max(TEXT_MAX, { error: `Max ${TEXT_MAX} characters.` });
export const rupeesSchema = z.coerce.number({ error: "Enter an amount." }).int({ error: "Whole rupees only." }).min(0).max(10_000_000);

/** Live helper for forms: the message for a mobile field, or null when valid. */
export function mobileIssue(v: string): string | null {
  const d = v.trim();
  if (!d) return "Enter a mobile number.";
  if (isValidMobile(d)) return null;
  if (d.startsWith("+")) return "Overseas numbers: + and 8 to 15 digits.";
  if (!/^\d+$/.test(d)) return "Digits only.";
  return `Must be 10 digits — ${d.length} entered.`;
}

// ───────────────────────────── Student registration (form) ─────────────────────────────

export const GENDERS = ["MALE", "FEMALE", "OTHER"] as const;
export type Gender = (typeof GENDERS)[number];
export const genderLabel: Record<Gender, string> = { MALE: "Male", FEMALE: "Female", OTHER: "Other" };
export const isGender = (v: unknown): v is Gender => typeof v === "string" && (GENDERS as readonly string[]).includes(v);

export const STUDENT_AGE_MIN = 2;
export const STUDENT_AGE_MAX = 30;

/** Whole years between a YYYY-MM-DD date of birth and a day (default: now, in IST). Null if invalid. */
export function ageOn(dob: string, on = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ist = new Date(on.getTime() + 5.5 * 3600_000);
  const nowMonth = ist.getUTCMonth() + 1;
  let age = ist.getUTCFullYear() - y;
  if (nowMonth < mo || (nowMonth === mo && ist.getUTCDate() < d)) age -= 1;
  return age;
}

/** Date of birth from the form: a real YYYY-MM-DD date, not in the future, with an age in range. */
export const dobSchema = z
  .string({ error: "Enter the date of birth." })
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Enter a valid date." })
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, { error: "Enter a valid date." })
  .refine((v) => {
    const age = ageOn(v);
    return age !== null && age >= STUDENT_AGE_MIN && age <= STUDENT_AGE_MAX;
  }, { error: `The student must be between ${STUDENT_AGE_MIN} and ${STUDENT_AGE_MAX} years old.` });

export const schoolSchema = z.string().trim().min(2, { error: "Enter the school name." }).max(120, { error: "Max 120 characters." });

/** Live helper for forms: the message for a date of birth field, or null when valid. */
export function dobIssue(v: string): string | null {
  const r = dobSchema.safeParse(v);
  return r.success ? null : (r.error.issues[0]?.message ?? "Enter a valid date.");
}

// ───────────────────────────── Formatting ─────────────────────────────

/** ₹1,73,600 (Indian grouping). */
export const formatINR = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** "YYYY-MM" for the current month in India. */
export const monthKey = (d = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" }).format(d);

/** "YYYY-MM-DD" today in India. */
export const istDate = (d = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

export const monthLabel = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y!, (m ?? 1) - 1, 1)));
};

/** Initials for avatar circles: "Madhuri Ishani" → "MI". */
export const initials = (name: string, max = 2) =>
  name
    .split(/[\s.]+/)
    .filter(Boolean)
    .slice(0, max)
    .map((w) => w[0]!.toUpperCase())
    .join("");
