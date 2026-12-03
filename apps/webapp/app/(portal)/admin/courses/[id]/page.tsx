import { formatINR, GRADES, gradeLabel, gradeNumber, isGrade } from "@dd/shared/domain";
import type { Metadata } from "next";
import { PageHeader, PillTabs } from "@/components/ui/kit";
import { api } from "@/lib/api";
import { requireAdmin } from "@/lib/portal";
import { RosterView, type Roster } from "./RosterView";

export const metadata: Metadata = { title: "Course students" };

/**
 * One course. Students who registered for it (approve them here), the active students with the
 * teacher handling each one, and the teachers who teach it. With ?grade= (from a grade on the
 * Courses page, or the grade picker here) only that grade is shown.
 */
export default async function CourseRosterPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ grade?: string | string[] }>;
}) {
  const { id } = await params;
  const { grade: raw } = await searchParams;
  const requested = typeof raw === "string" && isGrade(raw) ? raw : "";
  await requireAdmin(`/admin/courses/${id}`);
  const roster = await api<Roster>(`/v1/courses/${id}/roster${requested ? `?grade=${requested}` : ""}`);
  const { course, grade } = roster;
  const offered = GRADES.filter((g) => course.grades.includes(g)).sort((a, b) => gradeNumber(a) - gradeNumber(b));
  const base = `/admin/courses/${id}`;

  return (
    <>
      <PageHeader
        title={course.name}
        crumb="Academics / Courses"
        back={{ href: "/admin/courses", label: "Back to courses" }}
        note={`${formatINR(course.monthlyFee)} a month · ${grade ? `${gradeLabel(grade)} only` : "All grades this course is offered for"}${course.archived ? " · archived" : ""}`}
      />
      <div className="mb-4">
        <PillTabs
          active={grade ?? "all"}
          tabs={[
            { key: "all", label: "All grades", href: base },
            ...offered.map((g) => ({ key: g, label: `${gradeLabel(g)} (${roster.gradeCounts[g] ?? 0})`, href: `${base}?grade=${g}` })),
          ]}
        />
      </div>
      <RosterView roster={roster} />
    </>
  );
}
