import {
  type Board,
  effectiveSessionType,
  GRADES,
  type Grade,
  isValidMobile,
  type LearningMode,
  personNameSchema,
  type SessionType,
} from "@dd/shared/domain";
import type { Sheet } from "../../lib/xlsx-read";

/**
 * Reads the student roster sheets ("Stud_Details (…)") into plain rows. Headers are found by
 * their text, so a column moved in the spreadsheet doesn't break the import. Nothing is saved
 * here: every problem goes into `issues` and the row is left out (or the value left empty).
 */

export type RosterSubject = { subject: string; tutorName: string | null };

export type RosterRow = {
  /** Stable key for re-imports: sheet slug + the S.No. ("stud-details-grade-lkg-to-2/3"). */
  importRef: string;
  sheet: string;
  sNo: string;
  name: string;
  grade: Grade;
  board: Board;
  learningMode: LearningMode;
  sessionType: SessionType;
  parentName: string | null;
  mobile: string;
  subjects: RosterSubject[];
};

export type RosterIssue = { where: string; message: string };

export type ParsedRoster = {
  rows: RosterRow[];
  issues: RosterIssue[];
  /** Tutor name as typed → the spelling used in the database (merged variants). */
  tutorNames: Map<string, string>;
};

/** Spelling variants in the sheet that are the same person. Keys: lower case, no spaces. */
export const TUTOR_ALIASES: Record<string, string> = {
  nithyasri: "Nithyashri",
  kalaiselvan: "Kalaiselvan",
};

/** Header typos in the sheet, fixed on the way in. */
const SUBJECT_ALIASES: Record<string, string> = { "olmpiad & spell bee": "Olympiad & Spell Bee" };

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();
const tutorKey = (s: string) => s.toLowerCase().replace(/\s+/g, "");
export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function parseGrade(raw: string): Grade | null {
  const v = collapse(raw).toUpperCase().replace(/[\s-]/g, "");
  if (v === "PKG" || v === "PREKG") return "PRE_KG";
  if (v === "LKG" || v === "UKG") return v;
  if (/^\d{1,2}$/.test(v)) {
    const g = `GRADE_${Number(v)}` as Grade;
    return (GRADES as readonly string[]).includes(g) ? g : null;
  }
  return null;
}

export function parseBoard(raw: string): Board | null {
  const v = collapse(raw).toUpperCase().replace(/\s+/g, "");
  if (v === "CBSE") return "CBSE";
  if (v === "STATEBOARD" || v === "STATE") return "STATE_BOARD";
  if (v === "NIOS" || v === "IGCSE" || v === "IB") return v;
  return null;
}

export function parseClassType(raw: string): LearningMode | null {
  const v = collapse(raw).toLowerCase().replace(/\s+/g, "");
  if (v === "group") return "GROUP";
  if (v === "1to1" || v === "1:1") return "ONE_ON_ONE";
  return null;
}

export function parseTeachingMode(raw: string): SessionType | null {
  const v = collapse(raw).toLowerCase();
  if (v === "online") return "ONLINE";
  if (v === "offline") return "OFFLINE";
  return null;
}

/** Digits only; overseas numbers keep their "+". Spaces and dashes are dropped. */
export function normaliseMobile(raw: string): string {
  return raw.replace(/[\s-]/g, "");
}

const isYes = (v: string) => collapse(v).toLowerCase() === "yes";

export function parseRoster(sheets: Sheet[]): ParsedRoster {
  const rows: RosterRow[] = [];
  const issues: RosterIssue[] = [];
  const seenTutors = new Map<string, Map<string, number>>();

  for (const sheet of sheets) {
    const headerIdx = sheet.rows.findIndex((r) => (r ?? []).some((c) => collapse(c ?? "").toLowerCase() === "students name"));
    if (headerIdx < 0) continue; // not a roster sheet (e.g. the course list)

    const header = (sheet.rows[headerIdx] ?? []).map((c) => collapse(c ?? "").toLowerCase());
    const col = (label: string) => header.indexOf(label.toLowerCase());
    const cols = {
      sNo: col("S.No."),
      name: col("Students Name"),
      standard: col("Standard"),
      board: col("Board"),
      classType: col("Class Type"),
      teachingMode: col("Teaching Mode"),
      parent: col("Parents Name"),
      mobile: col("Communication Number"),
    };
    for (const [k, v] of Object.entries(cols)) {
      if (v < 0) issues.push({ where: sheet.name, message: `Column "${k}" is missing from the sheet.` });
    }
    if (Object.values(cols).some((v) => v < 0)) continue;

    // The subject row sits under the header: "English | Assigned Teacher | Tamil | …".
    const subjectRow = sheet.rows[headerIdx + 1] ?? [];
    const subjectCols: { subject: string; enrolled: number; teacher: number }[] = [];
    subjectRow.forEach((raw, c) => {
      const label = collapse(raw ?? "");
      if (!label || label.toLowerCase() === "assigned teacher") return;
      const subject = SUBJECT_ALIASES[label.toLowerCase()] ?? label;
      subjectCols.push({ subject, enrolled: c, teacher: c + 1 });
    });

    const sheetSlug = slugify(sheet.name);

    for (let r = headerIdx + 2; r < sheet.rows.length; r++) {
      const row = sheet.rows[r] ?? [];
      const sNo = collapse(row[cols.sNo] ?? "");
      const rawName = row[cols.name] ?? "";
      if (!sNo && !collapse(rawName)) continue; // blank line
      const where = `${sheet.name} · S.No ${sNo || r + 1}`;

      const name = collapse(rawName);
      const nameCheck = personNameSchema.safeParse(name);
      if (!nameCheck.success) {
        issues.push({ where, message: `Name "${name}" isn't valid (${nameCheck.error.issues[0]?.message ?? "check it"}). Row skipped.` });
        continue;
      }

      const grade = parseGrade(row[cols.standard] ?? "");
      const board = parseBoard(row[cols.board] ?? "");
      const learningMode = parseClassType(row[cols.classType] ?? "");
      const teaching = parseTeachingMode(row[cols.teachingMode] ?? "");
      const mobile = normaliseMobile(row[cols.mobile] ?? "");
      const problems: string[] = [];
      if (!grade) problems.push(`grade "${row[cols.standard] ?? ""}"`);
      if (!board) problems.push(`board "${row[cols.board] ?? ""}"`);
      if (!learningMode) problems.push(`class type "${row[cols.classType] ?? ""}"`);
      if (!teaching) problems.push(`teaching mode "${row[cols.teachingMode] ?? ""}"`);
      if (!isValidMobile(mobile)) problems.push(`mobile "${row[cols.mobile] ?? ""}"`);
      if (problems.length || !grade || !board || !learningMode || !teaching) {
        issues.push({ where, message: `${name}: unreadable ${problems.join(", ")}. Row skipped.` });
        continue;
      }

      const subjects: RosterSubject[] = [];
      for (const s of subjectCols) {
        const teacherRaw = collapse(row[s.teacher] ?? "");
        if (!isYes(row[s.enrolled] ?? "")) {
          if (teacherRaw) issues.push({ where, message: `${name}: ${s.subject} has a teacher (${teacherRaw}) but isn't marked Yes. Not imported.` });
          continue;
        }
        if (!teacherRaw) issues.push({ where, message: `${name}: ${s.subject} is marked Yes but has no teacher. Assign one on the student's page.` });
        if (teacherRaw) {
          const key = tutorKey(teacherRaw);
          const spellings = seenTutors.get(key) ?? new Map<string, number>();
          spellings.set(teacherRaw, (spellings.get(teacherRaw) ?? 0) + 1);
          seenTutors.set(key, spellings);
        }
        subjects.push({ subject: s.subject, tutorName: teacherRaw || null });
      }

      const parentName = collapse(row[cols.parent] ?? "") || null;
      rows.push({
        importRef: `${sheetSlug}/${sNo || r + 1}`,
        sheet: sheet.name,
        sNo: sNo || String(r + 1),
        name,
        grade,
        board,
        learningMode,
        // One-on-one is always online (the same rule the portal applies).
        sessionType: effectiveSessionType(learningMode, teaching),
        parentName: parentName ? parentName.slice(0, 100) : null,
        mobile,
        subjects,
      });
    }
  }

  // One spelling per tutor: an alias wins, otherwise the most used spelling.
  const tutorNames = new Map<string, string>();
  for (const [key, spellings] of seenTutors) {
    const canonical =
      TUTOR_ALIASES[key] ?? [...spellings.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0];
    for (const spelling of spellings.keys()) tutorNames.set(spelling, canonical);
  }
  for (const row of rows) for (const s of row.subjects) if (s.tutorName) s.tutorName = tutorNames.get(s.tutorName) ?? s.tutorName;

  return { rows, issues, tutorNames };
}
