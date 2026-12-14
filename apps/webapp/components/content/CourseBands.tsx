"use client";

import { formatINR, gradeLabel, type Grade } from "@dd/shared/domain";
import { useState } from "react";
import { WebsiteCourseEdit } from "./WebsiteCourseEdit";
import { cx } from "@/components/ui/kit";

/** One grade's fee lines, as the website's Courses page shows them. */
export type GradeFee = {
  grade: Grade;
  tuition?: { kind: "any4"; monthly: number } | { kind: "perSubject"; cbse: number | null; stateBoard: number | null };
  subjects: string[];
  olympiad?: { monthly: number; subjects: string[] };
  allSubjects?: { monthly: number };
  /** The course behind each fee line, so the admin can edit it. */
  ids?: { any4?: string; cbse?: string; stateBoard?: string; allSubjects?: string; olympiad?: string };
};

/** One grade band (tab) of the Courses page. */
export type CourseBand = {
  id: "foundation" | "9-10" | "11-12";
  tab: string;
  eyebrow: string;
  heading: string;
  note?: string;
  oneToOneHourly: number | null;
  grades: GradeFee[];
};

/**
 * The website's Courses page: grade band tabs and grade cards.
 */
export function CourseBands({ bands }: { bands: CourseBand[] }) {
  const [active, setActive] = useState<CourseBand["id"]>("foundation");
  const band = bands.find((b) => b.id === active) ?? bands[0];

  return (
    <div className="mt-4 space-y-4">
      {/* Band: eyebrow, heading and note, with the grade tabs beside them, as on the website */}
      {band && (
        <section className="rounded-[1.25rem] bg-white px-5 py-8 sm:px-8">
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-xs text-ghost">{band.eyebrow}</p>
              <h3 className="mt-8 text-4xl leading-[1.08] font-normal tracking-[-0.02em] text-ink md:text-[2.75rem]">{band.heading}</h3>
              {band.note && <p className="mt-3 text-sm text-ink-soft">{band.note}</p>}
            </div>
            <div role="tablist" aria-label="Grade" className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-full bg-mist p-1 md:mb-8">
              {bands.map((b) => (
                <button
                  key={b.id}
                  role="tab"
                  type="button"
                  aria-selected={b.id === band.id}
                  onClick={() => setActive(b.id)}
                  className={cx(
                    "rounded-full px-4 py-2 text-[0.8rem] whitespace-nowrap text-ink transition-colors md:px-5",
                    b.id === band.id ? "bg-sun font-medium" : "hover:bg-white",
                  )}
                >
                  {b.tab}
                </button>
              ))}
            </div>
          </div>

          {band.oneToOneHourly !== null && (
            <div className="mt-6 flex flex-col gap-3 rounded-[1.25rem] bg-mist px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-ink">
                <span className="font-medium">One-to-one</span> <span className="text-ink-soft">(any board) · charged per hour, per subject</span>
              </p>
            </div>
          )}

          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {band.grades.map((g) => (
              <GradeCard key={g.grade} item={g} />
            ))}
            {band.grades.length === 0 && (
              <p className="text-sm text-ink-soft sm:col-span-2 lg:col-span-3">Fees for these grades are being confirmed. Send an enquiry and we will share the details.</p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

const dash = "—";

/** One column layout for the header and every row, so CBSE and State board line up. */
const TABLE_COLS = "grid grid-cols-[minmax(0,1fr)_5.5rem_6.5rem] items-center gap-x-4";

/** How the flat fee is worded: "Any 4 subjects", or "All 3 subjects" when a grade offers fewer than 4. */
function anyLabel(count: number): string {
  if (count === 0 || count >= 4) return "Any 4 subjects";
  return count === 1 ? "1 subject" : `All ${count} subjects`;
}

const TAG_PILL = "inline-flex items-center rounded-full border border-current px-3 py-1.5 text-[0.6875rem] leading-none whitespace-nowrap";

function GradeCard({ item }: { item: GradeFee }) {
  const { tuition, subjects, olympiad, allSubjects } = item;
  // Edit button for the website's fee and subjects of one course. Saves to the website only.
  const edit = (id: string | undefined, label: string, fee: number, subjects?: string[]) =>
    id ? <WebsiteCourseEdit courseId={id} grade={item.grade} label={label} fee={fee} subjects={subjects} /> : null;
  // All Subjects totals: the per-subject fee for each board × the subjects in this grade.
  const totals =
    tuition?.kind === "perSubject"
      ? {
          CBSE: tuition.cbse === null ? null : tuition.cbse * subjects.length,
          "STATE BOARD": tuition.stateBoard === null ? null : tuition.stateBoard * subjects.length,
        }
      : { CBSE: null, "STATE BOARD": null };
  const name = gradeLabel(item.grade);
  const any4 = tuition?.kind === "any4";

  return (
    <article aria-label={name} className="rounded-[1.25rem] bg-frame p-1.5">
      <header className={cx("flex items-center justify-between gap-3 rounded-[1rem] px-5 py-4", any4 ? "bg-brand text-white" : "bg-sun text-ink")}>
        <h4 className="text-2xl font-medium">{name}</h4>
        {tuition && <span className={TAG_PILL}>{any4 ? anyLabel(subjects.length) : "Per subject"}</span>}
      </header>

      <div className="px-3 pb-3 pt-4">
        {tuition?.kind === "any4" && (
          <>
            {subjects.length > 0 && (
              <>
                <p className="text-[0.7rem] tracking-wide text-muted uppercase">Subjects</p>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {subjects.map((s) => (
                    <li key={s} className="rounded-full bg-white px-3 py-1 text-xs text-ink">
                      {s}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div className={cx("flex items-center justify-between rounded-xl bg-white px-4 py-3", subjects.length > 0 && "mt-4")}>
              <span className="text-xs text-ink-soft">{anyLabel(subjects.length)}</span>
              <span className="flex items-center gap-3">
                <span className="text-base font-medium text-ink">
                  {formatINR(tuition.monthly)} <span className="text-xs font-normal text-muted">/ month</span>
                </span>
                {edit(item.ids?.any4, "Edit fee", tuition.monthly, subjects)}
              </span>
            </div>
          </>
        )}

        {tuition?.kind === "perSubject" && (
          <>
            <div className={cx(TABLE_COLS, "pb-2 text-[0.7rem] tracking-wide text-muted uppercase")}>
              <span>Subject</span>
              <span className="text-right">CBSE</span>
              <span className="text-right">State board</span>
            </div>
            <ul className="divide-y divide-ink/10 border-t border-ink/10">
              {subjects.map((s) => (
                <li key={s} className={cx(TABLE_COLS, "py-2.5 text-sm")}>
                  <span className="text-ink">{s}</span>
                  <span className="text-right font-medium text-ink tabular-nums">{tuition.cbse !== null ? formatINR(tuition.cbse) : dash}</span>
                  <span className="text-right font-medium text-ink tabular-nums">{tuition.stateBoard !== null ? formatINR(tuition.stateBoard) : dash}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted">Per subject, per month.</p>
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              {edit(item.ids?.cbse, "Edit CBSE fees", tuition.cbse ?? 0, subjects)}
              {edit(item.ids?.stateBoard, "Edit State board fees", tuition.stateBoard ?? 0, subjects)}
            </div>
          </>
        )}

        {allSubjects && (
          <div className="mt-4 rounded-xl bg-white px-5 py-5 text-center shadow-sm">
            <p className="text-sm font-medium text-ink">All Subjects</p>
            <div className="mt-4 grid grid-cols-2 gap-4">
              {(["CBSE", "STATE BOARD"] as const).map((label) => {
                const total = totals[label];
                return (
                  <div key={label} className="rounded-lg bg-frame px-3 py-3">
                    <p className="text-[0.7rem] tracking-wide text-muted uppercase">{label}</p>
                    <p className="mt-2 text-sm text-muted line-through tabular-nums">{total === null ? dash : formatINR(total)}</p>
                    <p className="mt-1 text-base font-medium text-ink tabular-nums">{total === null ? dash : formatINR(total - 1000)}</p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {olympiad && (
          <div className={cx("rounded-xl bg-white px-4 py-3", tuition && "mt-4")}>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-ink">Olympiad &amp; Spell Bee</span>
              <span className="flex items-center gap-3">
                <span className="text-base font-medium text-ink">
                  {formatINR(olympiad.monthly)} <span className="text-xs font-normal text-muted">/ month</span>
                </span>
                {edit(item.ids?.olympiad, "Edit", olympiad.monthly, olympiad.subjects)}
              </span>
            </div>
            {olympiad.subjects.length > 0 && <p className="mt-1 text-xs text-muted">{olympiad.subjects.join(" · ")}</p>}
          </div>
        )}
      </div>
    </article>
  );
}
