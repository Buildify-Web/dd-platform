import { boardsLabel, courseCategoryLabel, formatINR, learningModeLabel, type Board, type CourseCategory, type Grade, type LearningMode } from "@dd/shared/domain";
import type { Metadata } from "next";
import Link from "next/link";
import { ICap } from "@/components/portal/icons";
import { Card, Empty, PageHeader, PillTabs, Pill, Table, td, th } from "@/components/ui/kit";
import { api } from "@/lib/api";
import { gradeRange } from "@/lib/format";
import { requireAdmin } from "@/lib/portal";
import { CourseActions, CourseDialogButton, type CourseRow } from "./CourseForm";
import { GradeView } from "./GradeView";
import { type AdminCourse, gradeCards } from "./courseGrades";

export const metadata: Metadata = { title: "Courses" };

/** How many subjects a course row lists before "+ more". */
const SUBJECTS_SHOWN = 5;

/** The unit a course is charged in, in plain words. */
const feeUnit = (c: CourseRow) => (c.pricing === "PER_HOUR" ? "/ hour" : "/ month");

/**
 * Courses. By default, one card per grade with its subjects and fees, so the admin can see what a
 * grade is offered. "By course" lists every course with its grades, subjects and fee.
 */
export default async function CoursesPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  await requireAdmin("/admin/courses");
  const { view } = await searchParams;
  const mode = view === "courses" ? "courses" : "grades";
  const { rows } = await api<{ rows: AdminCourse[] }>("/v1/courses");

  return (
    <>
      <PageHeader title="Courses" crumb="Academics / Courses" actions={<CourseDialogButton />} note="Fee changes apply from the next monthly fee." />
      <div className="mb-4">
        <PillTabs
          active={mode}
          tabs={[
            { key: "grades", label: "By grade", href: "/admin/courses" },
            { key: "courses", label: "By course", href: "/admin/courses?view=courses" },
          ]}
        />
      </div>

      {mode === "grades" ? (
        <GradeView cards={gradeCards(rows)} />
      ) : (
        <Card pad={false}>
          {rows.length === 0 ? (
            <Empty title="No courses yet" icon={<ICap className="size-5" />}>
              Add the courses parents can enrol in.
            </Empty>
          ) : (
            <div className="px-4 sm:px-5">
              <Table>
                <thead>
                  <tr>
                    <th className={th}>Course</th>
                    <th className={th}>Grades</th>
                    <th className={th}>Subjects</th>
                    <th className={th}>Fee</th>
                    <th className={`${th} text-right`}>Enrolments</th>
                    <th className={th}>Status</th>
                    <th className={`${th} text-right`}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => {
                    const subjects = [...new Set(Object.values(c.gradeSubjects).flat())];
                    return (
                      <tr key={c.id} className={c.archived ? "opacity-60" : undefined}>
                        <td className={td}>
                          <Link href={`/admin/courses/${c.id}`} className="text-[14px] text-ink hover:text-brand hover:underline">
                            {c.name}
                          </Link>
                          <p className="text-[12px] text-muted">
                            {courseCategoryLabel[c.category as CourseCategory]} · {learningModeLabel(c.learningMode as LearningMode)} · {boardsLabel(c.boards as Board[])}
                            {c.isMandatory ? " · mandatory for Grades 9–10" : ""}
                          </p>
                        </td>
                        <td className={`${td} whitespace-nowrap text-ink-soft`}>{gradeRange(c.grades as Grade[])}</td>
                        <td className={td}>
                          {subjects.length ? (
                            <ul className="flex flex-wrap gap-1">
                              {subjects.slice(0, SUBJECTS_SHOWN).map((s) => (
                                <li key={s} className="rounded-full border border-line px-2 py-0.5 text-[11.5px] text-ink-soft">
                                  {s}
                                </li>
                              ))}
                              {subjects.length > SUBJECTS_SHOWN && <li className="px-1 text-[11.5px] text-muted">+{subjects.length - SUBJECTS_SHOWN} more</li>}
                            </ul>
                          ) : (
                            <span className="text-[12.5px] text-muted">No subject list</span>
                          )}
                        </td>
                        <td className={`${td} whitespace-nowrap tabular-nums`}>
                          <span className="text-[14px] text-ink">{formatINR(c.monthlyFee)}</span>
                          <span className="text-[12px] text-muted"> {feeUnit(c)}</span>
                        </td>
                        <td className={`${td} text-right tabular-nums`}>{c.students}</td>
                        <td className={td}>{c.archived ? <Pill>Archived</Pill> : c.published ? <Pill tone="green">Published</Pill> : <Pill tone="sun">Hidden</Pill>}</td>
                        <td className={`${td} text-right`}>
                          <CourseActions course={c} archived={c.archived} students={c.students} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>
          )}
        </Card>
      )}
    </>
  );
}
