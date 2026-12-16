"use client";

import { useState } from "react";
import { formatINR, gradeLabel } from "@dd/shared/domain";
import type { FeeBand, FeeBandId, GradeFee } from "@/content/grade-fees";
import { cx } from "@/components/ui";

/** Grade tabs. Each grade shows its subjects and fees, all from the backend. Nothing links out. */
export function GradeTabs({ bands, initial }: { bands: FeeBand[]; initial: FeeBandId }) {
  const [active, setActive] = useState<FeeBandId>(initial);
  const band = bands.find((b) => b.id === active) ?? bands[0]!;

  return (
    <>
      <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="eyebrow">{band.eyebrow}</p>
          <h2 className="section-title mt-8 text-4xl text-ink md:text-[2.75rem]">{band.heading}</h2>
          {band.note && <p className="mt-3 text-sm text-ink-soft">{band.note}</p>}
        </div>
        <div role="tablist" aria-label="Grade" className="no-scrollbar flex w-fit max-w-full gap-1 overflow-x-auto rounded-full bg-mist p-1 md:mb-8">
          {bands.map((b) => (
            <button
              key={b.id}
              role="tab"
              type="button"
              id={`tab-${b.id}`}
              aria-selected={b.id === active}
              aria-controls={`panel-${b.id}`}
              onClick={() => setActive(b.id)}
              className={cx(
                "whitespace-nowrap rounded-full px-4 py-2 text-[0.8rem] text-ink transition-colors md:px-5",
                b.id === active ? "bg-sun font-medium" : "hover:bg-white",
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

      <div
        role="tabpanel"
        id={`panel-${band.id}`}
        aria-labelledby={`tab-${band.id}`}
        className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
      >
        {band.grades.map((g) => (
          <GradeCard key={g.grade} item={g} />
        ))}
        {band.grades.length === 0 && (
          <p className="text-sm text-ink-soft sm:col-span-2 lg:col-span-3">
            Fees for these grades are being confirmed. Send an enquiry and we will share the details.
          </p>
        )}
      </div>
    </>
  );
}

const dash = "—";

/** One column layout for the header and every row, so CBSE and State board line up. */
const TABLE_COLS = "grid grid-cols-[minmax(0,1fr)_5.5rem_6.5rem] items-center gap-x-4";

/**
 * How the flat fee is worded. It covers any 4 subjects, but a grade can offer fewer than 4, so the
 * wording counts what is offered: "Any 4 subjects", or "All 3 subjects" for LKG.
 */
function anyLabel(count: number): string {
  if (count === 0 || count >= 4) return "Any 4 subjects";
  return count === 1 ? "1 subject" : `All ${count} subjects`;
}

function GradeCard({ item }: { item: GradeFee }) {
  const { tuition, subjects, olympiad, allSubjects } = item;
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
        <h3 className="text-2xl font-medium">{name}</h3>
        {tuition && <span className="tag-pill">{any4 ? anyLabel(subjects.length) : "Per subject"}</span>}
      </header>

      <div className="px-3 pb-3 pt-4">
        {tuition?.kind === "any4" && (
          <>
            {subjects.length > 0 && (
              <>
                <p className="text-[0.7rem] uppercase tracking-wide text-muted">Subjects</p>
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
              <span className="text-base font-medium text-ink">
                {formatINR(tuition.monthly)} <span className="text-xs font-normal text-muted">/ month</span>
              </span>
            </div>
          </>
        )}

        {tuition?.kind === "perSubject" && (
          <>
            <div className={cx(TABLE_COLS, "pb-2 text-[0.7rem] uppercase tracking-wide text-muted")}>
              <span>Subject</span>
              <span className="text-right">CBSE</span>
              <span className="text-right">State board</span>
            </div>
            <ul className="divide-y divide-ink/10 border-t border-ink/10">
              {subjects.map((s) => (
                <li key={s} className={cx(TABLE_COLS, "py-2.5 text-sm")}>
                  <span className="text-ink">{s}</span>
                  <span className="text-right font-medium tabular-nums text-ink">{tuition.cbse !== null ? formatINR(tuition.cbse) : dash}</span>
                  <span className="text-right font-medium tabular-nums text-ink">{tuition.stateBoard !== null ? formatINR(tuition.stateBoard) : dash}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted">Per subject, per month.</p>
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
                    <p className="text-[0.7rem] uppercase tracking-wide text-muted">{label}</p>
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
              <span className="text-base font-medium text-ink">
                {formatINR(olympiad.monthly)} <span className="text-xs font-normal text-muted">/ month</span>
              </span>
            </div>
            {olympiad.subjects.length > 0 && <p className="mt-1 text-xs text-muted">{olympiad.subjects.join(" · ")}</p>}
          </div>
        )}

      </div>
    </article>
  );
}
