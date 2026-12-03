/**
 * Loads the client's student roster spreadsheet and course price list into the database.
 *
 *   pnpm --filter @dd/backend import:roster -- "<path to the .xlsx>"            dry run (writes nothing)
 *   pnpm --filter @dd/backend import:roster -- "<path to the .xlsx>" --apply    writes to the database
 *
 * The spreadsheet is read from where it is and never copied into the repo: it holds children's
 * names and parents' phone numbers. Re-running is safe (see modules/roster/import.ts).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { disconnectDb } from "../lib/db";
import { readXlsx } from "../lib/xlsx-read";
import { importRoster, type ImportReport } from "../modules/roster/import";
import { parseRoster } from "../modules/roster/parse";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const file = args.find((a) => !a.startsWith("--"));

if (!file) {
  console.error('Usage: pnpm --filter @dd/backend import:roster -- "<file.xlsx>" [--apply]');
  process.exit(1);
}

function print(report: ImportReport) {
  const line = (s = "") => console.log(s);
  line(`\n${report.mode === "applied" ? "APPLIED" : "DRY RUN (nothing written)"}\n`);

  line(`Courses (price list): ${report.courses.created} to create, ${report.courses.existing} already there`);
  for (const c of report.courses.rows) line(`  ${c.key}  ₹${c.fee}  ${c.name}${c.note ? `\n         ⚠ ${c.note}` : ""}`);

  line(`\nTeachers: ${report.tutors.created} to add (no login yet), ${report.tutors.existing} already on the staff list`);
  for (const t of report.tutors.list) line(`  ${t.name.padEnd(16)} ${String(t.students).padStart(3)} students   ${t.subjects.join(", ")}`);
  if (report.tutors.merged.length) {
    line("  Spellings merged into one teacher:");
    for (const m of report.tutors.merged) line(`    "${m.typed}" → "${m.used}"`);
  }

  const s = report.students;
  line(`\nStudents: ${s.total} rows read`);
  for (const g of s.byGrade) line(`  ${g.grade.padEnd(9)} ${g.count}`);
  line(`  imported ${s.imported} (${s.enrolments} course enrolments, ${s.subjects} subject lines)`);
  if (s.alreadyImported) line(`  already imported before: ${s.alreadyImported}`);
  if (s.possibleDuplicates.length) line(`  skipped, possible duplicate of an existing student: ${s.possibleDuplicates.join("; ")}`);
  if (s.failed.length) for (const f of s.failed) line(`  FAILED ${f.ref}: ${f.message}`);

  if (report.issues.length) {
    line(`\nTo check with the client (${report.issues.length}):`);
    for (const i of report.issues) line(`  - [${i.where}] ${i.message}`);
  }
  line();
}

async function main() {
  const path = resolve(file!);
  const sheets = readXlsx(readFileSync(path));
  const parsed = parseRoster(sheets);
  const report = await importRoster(parsed, { apply });
  print(report);
  if (!apply) console.log("Run again with --apply to write these to the database.");
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => disconnectDb());
