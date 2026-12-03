import { boardLabel, type Board, gradeLabel, isGrade, type Grade } from "@dd/shared/domain";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, Empty, PageHeader, Pill, Table, td, th } from "@/components/ui/kit";
import { api, param, qs, type SearchParams } from "@/lib/api";
import { requireAdmin } from "@/lib/portal";

export const metadata: Metadata = { title: "Subject students" };

type Row = {
  id: string;
  code: string;
  name: string;
  board: Board | null;
  parentName: string | null;
  mobile: string;
  teacher: string | null;
  courses: string[];
};

/** The students of one grade who take one subject. Reached from a subject on the Courses page. */
export default async function SubjectStudentsPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const grade = param(sp.grade);
  const subject = param(sp.subject).trim();
  if (!isGrade(grade) || !subject) redirect("/admin/courses");
  await requireAdmin("/admin/courses");
  const { students } = await api<{ students: Row[] }>(`/v1/courses/by-subject${qs({ grade, subject })}`);
  const g = grade as Grade;

  return (
    <>
      <PageHeader
        title={`${gradeLabel(g)} · ${subject}`}
        crumb="Academics / Courses"
        back={{ href: "/admin/courses", label: "Back to courses" }}
        note={`${students.length} student${students.length === 1 ? "" : "s"} take ${subject} in ${gradeLabel(g)}`}
      />
      <Card pad={false}>
        {students.length === 0 ? (
          <div className="px-4 pb-5 sm:px-5">
            <Empty title={`No student in ${gradeLabel(g)} takes ${subject} yet`}>Subjects are set when a student is approved or added, or on the student&apos;s Subjects tab.</Empty>
          </div>
        ) : (
          <div className="px-4 pb-2 sm:px-5">
            <Table>
              <thead>
                <tr>
                  <th className={th}>Student</th>
                  <th className={th}>Courses</th>
                  <th className={th}>Teacher</th>
                  <th className={th}>Parent</th>
                </tr>
              </thead>
              <tbody>
                {students.map((s) => (
                  <tr key={s.id}>
                    <td className={td}>
                      <Link href={`/admin/students/${s.id}`} className="text-[14px] text-ink hover:text-brand hover:underline">
                        {s.name}
                      </Link>
                      <p className="text-[12px] text-muted">
                        {s.code}
                        {s.board ? ` · ${boardLabel[s.board]}` : ""}
                      </p>
                    </td>
                    <td className={td}>
                      <ul className="flex flex-wrap gap-1">
                        {s.courses.map((c) => (
                          <li key={c}>
                            <Pill>{c}</Pill>
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className={`${td} text-[13.5px]`}>{s.teacher ?? <span className="text-muted">Not allocated</span>}</td>
                    <td className={td}>
                      <p className="text-[13.5px] text-ink-soft">{s.parentName || "—"}</p>
                      <p className="text-[12px] text-muted">{s.mobile}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </Card>
    </>
  );
}
