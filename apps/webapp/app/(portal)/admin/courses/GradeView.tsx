import { type Grade, gradeLabel, olympiadSubjectsOfGrade } from "@dd/shared/domain";
import Link from "next/link";
import { cx } from "@/components/ui/kit";
import type { GradeCard, GradeLine } from "./courseGrades";

const sectionLabel = "text-[11px] font-medium uppercase tracking-[0.12em] text-muted";

/** A fee line that opens its course. */
function FeeRow({ line, grade }: { line: GradeLine; grade: Grade }) {
  return (
    <Link href={`/admin/courses/${line.id}?grade=${grade}`} className="group flex items-start justify-between gap-3 py-3">
      <span className="min-w-0">
        <span className="block text-[13.5px] text-ink group-hover:text-brand group-hover:underline">{line.title}</span>
        <span className="block text-[12px] text-muted">{line.note}</span>
      </span>
      <span className="shrink-0 whitespace-nowrap text-right text-[13.5px] font-medium tabular-nums text-ink">{line.amount}</span>
    </Link>
  );
}

/**
 * The Courses page by grade. Each grade card has three clear parts: its subjects, its tuition fees,
 * and the Olympiad & Spell Bee course, which is a separate course and is shown on its own.
 */
export function GradeView({ cards }: { cards: GradeCard[] }) {
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {cards.map((card) => {
        const nothing = card.tuition.length === 0 && !card.olympiad;
        return (
          <article key={card.grade} className={cx("flex flex-col rounded-2xl border border-line bg-white p-5", nothing && "opacity-60")}>
            <header className="flex items-baseline justify-between gap-3 border-b border-line pb-3">
              <h3 className="text-[18px] font-medium text-ink">{gradeLabel(card.grade)}</h3>
              <span className="whitespace-nowrap text-[12px] text-muted">
                {card.enrolments} enrolment{card.enrolments === 1 ? "" : "s"}
              </span>
            </header>

            {card.tuition.length > 0 && (
              <section className="mt-4">
                <p className={sectionLabel}>Subjects · tap one to see its students</p>
                {card.subjects.length > 0 ? (
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {card.subjects.map((s) => (
                      <li key={s}>
                        <Link
                          href={`/admin/courses/subject?grade=${card.grade}&subject=${encodeURIComponent(s)}`}
                          className="inline-block rounded-full border border-line px-2.5 py-1 text-[12px] text-ink transition-colors hover:border-brand hover:bg-sage/40 hover:text-brand"
                        >
                          {s}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-[13px] text-muted">No subject list yet. Add one on the course.</p>
                )}

                <p className={cx(sectionLabel, "mt-5")}>Tuition fees</p>
                <ul className="mt-1 divide-y divide-line">
                  {card.tuition.map((l) => (
                    <li key={l.id}>
                      <FeeRow line={l} grade={card.grade} />
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {card.tuition.length === 0 && card.olympiad && (
              <p className="mt-4 rounded-xl bg-mist px-4 py-3 text-[13px] text-ink-soft">No tuition course for this grade. Only Olympiad &amp; Spell Bee is offered.</p>
            )}

            {card.olympiad && (
              <section className="mt-4 rounded-xl border border-brand/25 bg-sage/40 px-4 py-3">
                <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-brand">Separate course</p>
                <Link href={`/admin/courses/${card.olympiad.id}?grade=${card.grade}`} className="group mt-1 flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block text-[13.5px] font-medium text-ink group-hover:text-brand group-hover:underline">Olympiad &amp; Spell Bee</span>
                    <span className="block text-[12px] text-muted">{card.olympiad.note}</span>
                    {olympiadSubjectsOfGrade(card.grade).length > 0 && (
                      <span className="mt-1 block text-[12px] text-ink-soft">{olympiadSubjectsOfGrade(card.grade).join(" · ")}</span>
                    )}
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-right text-[13.5px] font-medium tabular-nums text-ink">{card.olympiad.amount}</span>
                </Link>
              </section>
            )}

            {nothing && <p className="mt-4 text-[13px] text-muted">No course is offered for this grade yet.</p>}
          </article>
        );
      })}
    </div>
  );
}
