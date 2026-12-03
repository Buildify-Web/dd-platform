import { gradeLabel, gradeNumber, type Grade } from "@dd/shared/domain";
import { nextStaffCode, nextStudentCode } from "../../lib/codes";
import { db } from "../../lib/db";
import { audit } from "../../services/audit";
import { coursesForStudent, gradeSubjectsFor, PRICE_LIST, subjectsOf } from "./catalogue";
import type { ParsedRoster, RosterIssue } from "./parse";

/**
 * Loads the parsed roster into the database: the price-list courses, the tutors, and every
 * student with their subjects, tutors and course enrolments. Safe to run again: courses are
 * matched by sourceKey, students by importRef, tutors by name. Nothing already in the database
 * is changed. With apply = false it only plans and reports.
 */

export type ImportReport = {
  mode: "dry-run" | "applied";
  courses: { created: number; existing: number; rows: { key: string; name: string; fee: number; note?: string }[] };
  tutors: { created: number; existing: number; list: { name: string; students: number; subjects: string[] }[]; merged: { typed: string; used: string }[] };
  students: {
    total: number;
    imported: number;
    alreadyImported: number;
    possibleDuplicates: string[];
    failed: { ref: string; message: string }[];
    byGrade: { grade: string; count: number }[];
    enrolments: number;
    subjects: number;
  };
  /** Rows and values to check with the client (parse problems and course matches). */
  issues: RosterIssue[];
};

export async function importRoster(parsed: ParsedRoster, opts: { apply: boolean }): Promise<ImportReport> {
  const { apply } = opts;
  const report: ImportReport = {
    mode: apply ? "applied" : "dry-run",
    courses: { created: 0, existing: 0, rows: [] },
    tutors: { created: 0, existing: 0, list: [], merged: [] },
    students: { total: parsed.rows.length, imported: 0, alreadyImported: 0, possibleDuplicates: [], failed: [], byGrade: [], enrolments: 0, subjects: 0 },
    issues: [...parsed.issues],
  };

  // ── Courses (the price list) ──
  const keys = PRICE_LIST.map((r) => r.key);
  const existingCourses = await db().course.findMany({ where: { sourceKey: { in: keys } }, select: { id: true, sourceKey: true } });
  const courseIdByKey = new Map(existingCourses.map((c) => [c.sourceKey!, c.id]));
  for (const row of PRICE_LIST) {
    report.courses.rows.push({ key: row.key, name: row.name, fee: row.monthlyFee, ...(row.note ? { note: row.note } : {}) });
    if (courseIdByKey.has(row.key)) {
      report.courses.existing++;
      continue;
    }
    report.courses.created++;
    if (apply) {
      const c = await db().course.create({
        data: {
          name: row.name,
          category: row.category,
          grades: row.grades,
          boards: row.boards,
          learningMode: row.learningMode,
          pricing: row.pricing,
          gradeSubjects: gradeSubjectsFor(row),
          subjects: subjectsOf(gradeSubjectsFor(row)),
          monthlyFee: row.monthlyFee,
          published: true,
          sourceKey: row.key,
        },
      });
      courseIdByKey.set(row.key, c.id);
    } else {
      courseIdByKey.set(row.key, `planned:${row.key}`); // placeholder so the dry run counts enrolments
    }
  }

  // ── Teachers: a roster name is a staff record. An existing staff member with that name is used;
  // a new one is created with no login (status NO_LOGIN) until an admin gives them one. ──
  const tutorNames = [...new Set(parsed.rows.flatMap((r) => r.subjects.map((s) => s.tutorName).filter((n): n is string => !!n)))].sort();
  const existingStaff = await db().user.findMany({ where: { role: "STAFF", name: { in: tutorNames } }, select: { id: true, name: true } });
  const staffIdByName = new Map<string, string>();
  for (const u of existingStaff) if (!staffIdByName.has(u.name)) staffIdByName.set(u.name, u.id);
  report.tutors.existing = staffIdByName.size;
  for (const name of tutorNames) {
    if (staffIdByName.has(name)) continue;
    report.tutors.created++;
    if (apply) {
      const u = await db().user.create({ data: { name, role: "STAFF", status: "NO_LOGIN", staffCode: await nextStaffCode() } });
      staffIdByName.set(name, u.id);
    }
  }
  report.tutors.merged = [...parsed.tutorNames.entries()].filter(([typed, used]) => typed !== used).map(([typed, used]) => ({ typed, used }));

  // ── Students ──
  const perTutor = new Map<string, { students: Set<string>; subjects: Set<string> }>();
  const gradeCounts = new Map<Grade, number>();
  for (const row of parsed.rows) {
    gradeCounts.set(row.grade, (gradeCounts.get(row.grade) ?? 0) + 1);
    for (const s of row.subjects) {
      if (!s.tutorName) continue;
      const t = perTutor.get(s.tutorName) ?? { students: new Set<string>(), subjects: new Set<string>() };
      t.students.add(row.importRef);
      t.subjects.add(s.subject);
      perTutor.set(s.tutorName, t);
    }
  }
  report.tutors.list = tutorNames.map((name) => ({
    name,
    students: perTutor.get(name)?.students.size ?? 0,
    subjects: [...(perTutor.get(name)?.subjects ?? [])].sort(),
  }));
  report.students.byGrade = [...gradeCounts.entries()]
    .sort((a, b) => gradeNumber(a[0]) - gradeNumber(b[0]))
    .map(([g, count]) => ({ grade: gradeLabel(g), count }));

  for (const row of parsed.rows) {
    const where = `${row.sheet} · S.No ${row.sNo}`;
    const existing = await db().student.findUnique({ where: { importRef: row.importRef }, select: { id: true } });
    if (existing) {
      report.students.alreadyImported++;
      continue;
    }
    // A student already on the system under the same name and mobile is never imported twice.
    const twin = await db().student.findFirst({ where: { name: row.name, mobile: row.mobile }, select: { id: true } });
    if (twin) {
      report.students.possibleDuplicates.push(`${row.name} (${where})`);
      continue;
    }

    const plan = coursesForStudent({ grade: row.grade, board: row.board, learningMode: row.learningMode, subjects: row.subjects.map((s) => s.subject) });
    for (const message of plan.issues) report.issues.push({ where, message: `${row.name}: ${message}` });
    const enrolments = plan.enrolments
      .map((e) => ({ courseId: courseIdByKey.get(e.key), units: e.units }))
      .filter((e): e is { courseId: string; units: number } => !!e.courseId);

    // One row per subject: a subject listed twice keeps its first tutor.
    const subjects = new Map<string, string | null>();
    for (const s of row.subjects) if (!subjects.has(s.subject)) subjects.set(s.subject, s.tutorName ? (staffIdByName.get(s.tutorName) ?? null) : null);

    report.students.imported++;
    report.students.enrolments += enrolments.length;
    report.students.subjects += subjects.size;
    if (!apply) continue;

    try {
      await db().$transaction(async (tx) => {
        await tx.student.create({
          data: {
            code: await nextStudentCode(tx),
            name: row.name,
            grade: row.grade,
            parentName: row.parentName,
            mobile: row.mobile,
            board: row.board,
            sessionType: row.sessionType,
            learningMode: row.learningMode,
            importRef: row.importRef,
            enrolments: { create: enrolments.map((e) => ({ courseId: e.courseId, units: e.units })) },
            subjects: { create: [...subjects].map(([subject, staffId]) => ({ subject, staffId })) },
          },
        });
      });
    } catch (err) {
      report.students.imported--;
      report.students.failed.push({ ref: where, message: err instanceof Error ? err.message : "unknown error" });
    }
  }

  if (apply && report.students.imported > 0) {
    await audit(null, {
      area: "STUDENTS",
      action: "roster.import",
      summary: `imported ${report.students.imported} students with their subjects and tutors from the roster spreadsheet`,
      after: { students: report.students.imported, tutors: report.tutors.created, courses: report.courses.created },
    });
  }
  return report;
}
