"use client";

import { FLAT_SUBJECT_LIMIT, formatINR, type Grade, hasSubjectChoice, type CoursePricing, type SubjectPicks } from "@dd/shared/domain";
import { cx } from "@/components/ui/kit";

/** A course the admin can offer a student: its subject list for the grade is `gradeSubjects[grade]`. */
export type PickableCourse = {
  id: string;
  name: string;
  pricing: CoursePricing;
  monthlyFee: number;
  gradeSubjects: Partial<Record<Grade, string[]>>;
};

/** The fee in a course's heading. Per-subject fees are shown on each subject instead. */
function courseFee(c: PickableCourse, flat: boolean) {
  if (c.pricing === "PER_HOUR") return `${formatINR(c.monthlyFee)}/hour per subject`;
  if (flat) return `${formatINR(c.monthlyFee)}/mo for any ${FLAT_SUBJECT_LIMIT}`;
  return `${formatINR(c.monthlyFee)} per subject/mo`;
}

/**
 * Picks the courses and subjects for a student. A course with a subject list shows each subject to
 * tick, with its fee; a course without one (Olympiad, 1-to-1) is ticked as a whole. Mandatory
 * courses are always on, with all their subjects.
 */
export function SubjectPicker({
  courses,
  grade,
  plainIds,
  picks,
  mandatoryIds = [],
  disabled,
  onPlain,
  onSubject,
}: {
  courses: PickableCourse[];
  grade: Grade | "";
  /** Courses taken as a whole, ticked. */
  plainIds: string[];
  /** Subjects picked per course. */
  picks: SubjectPicks;
  /** Courses that are always included (Grades 9–10 Maths & Science). */
  mandatoryIds?: string[];
  disabled?: boolean;
  onPlain: (courseId: string) => void;
  onSubject: (courseId: string, subject: string) => void;
}) {
  if (!courses.length) return <p className="text-[13.5px] text-muted">No published courses for this grade, board and learning mode.</p>;

  return (
    <div className="grid gap-2">
      {courses.map((c) => {
        const list = grade ? (c.gradeSubjects[grade] ?? []) : [];
        const locked = mandatoryIds.includes(c.id);

        if (hasSubjectChoice({ pricing: c.pricing, subjects: list })) {
          const flat = c.pricing === "FLAT";
          const chosen = picks[c.id] ?? (locked ? list : []);
          const full = flat && chosen.length >= FLAT_SUBJECT_LIMIT;
          return (
            <div key={c.id} className="rounded-xl border border-line bg-white px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <span className="text-[13.5px] text-ink">
                  {c.name}
                  {locked && <span className="ml-2 text-[11px] text-muted">required</span>}
                </span>
                <span className="shrink-0 whitespace-nowrap text-[12px] text-ink-soft">{courseFee(c, flat)}</span>
              </div>
              <div className="mt-3 grid gap-1 sm:grid-cols-2">
                {list.map((s) => {
                  const on = chosen.includes(s);
                  const off = disabled || locked || (!on && full);
                  return (
                    <button
                      key={s}
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      disabled={off}
                      onClick={() => onSubject(c.id, s)}
                      className={cx(
                        "flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-[13px] text-ink transition-colors hover:bg-mist disabled:cursor-not-allowed disabled:opacity-50",
                        on && "bg-mist",
                      )}
                    >
                      <span className="flex items-center gap-2.5">
                        <span className={cx("grid size-4 shrink-0 place-items-center rounded border", on ? "border-ink bg-ink text-white" : "border-ink/40")} aria-hidden>
                          {on && "✓"}
                        </span>
                        {s}
                      </span>
                      {!flat && <span className="shrink-0 text-[12px] text-ink-soft">{formatINR(c.monthlyFee)}/mo</span>}
                    </button>
                  );
                })}
              </div>
              {flat && (
                <p className="mt-2 text-[12px] text-muted">
                  Choose up to {FLAT_SUBJECT_LIMIT} · {chosen.length} chosen
                </p>
              )}
            </div>
          );
        }

        const on = plainIds.includes(c.id) || locked;
        return (
          <button
            key={c.id}
            type="button"
            role="checkbox"
            aria-checked={on}
            disabled={disabled || locked}
            onClick={() => onPlain(c.id)}
            className={cx(
              "flex items-center justify-between gap-3 rounded-xl border px-4 py-3 transition-colors disabled:cursor-not-allowed disabled:opacity-60",
              on ? "border-ink bg-ink/5" : "border-line bg-white hover:border-ink",
            )}
          >
            <span className="flex min-w-0 items-center gap-3">
              <span className={cx("grid size-4 shrink-0 place-items-center rounded border", on ? "border-ink bg-ink text-white" : "border-ink/40")} aria-hidden>
                {on && "✓"}
              </span>
              <span className="min-w-0 text-left">
                <span className="block text-[13.5px] text-ink">
                  {c.name}
                  {locked && <span className="ml-2 text-[11px] text-muted">required</span>}
                </span>
                {c.pricing === "PER_HOUR" && <span className="mt-0.5 block text-[12px] text-muted">Any individual subject</span>}
              </span>
            </span>
            <span className="shrink-0 whitespace-nowrap text-[12px] text-ink-soft">{c.pricing === "PER_HOUR" ? `${formatINR(c.monthlyFee)}/hour per subject` : `${formatINR(c.monthlyFee)}/mo`}</span>
          </button>
        );
      })}
    </div>
  );
}
