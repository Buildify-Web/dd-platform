import type { Metadata } from "next";
import { AttendanceSheet, type Sheet } from "@/components/teaching/AttendanceSheet";
import { ClassTabs } from "@/components/teaching/ClassTabs";
import { StartPicker } from "@/components/teaching/StartPicker";
import { Card, Empty } from "@/components/ui/kit";
import { api, param, qs, type SearchParams } from "@/lib/api";
import { requireStaff } from "@/lib/portal";

export const metadata: Metadata = { title: "Mark attendance" };

const today = () => new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(new Date());

/** One class this teacher marks: grade, course and subject, from GET /v1/attendance/groups. */
type Group = { key: string; grade: string; courseId: string; subject: string; courseName: string; label: string; studentCount: number };

/** Design (staff): "Mark attendance" with class tabs and P / A. */
export default async function StaffAttendancePage({ searchParams }: { searchParams: SearchParams }) {
  await requireStaff("/staff/attendance");
  const sp = await searchParams;
  const { groups } = await api<{ groups: Group[] }>("/v1/attendance/groups", "staff");
  if (!groups.length)
    return (
      <Card>
        <Empty title="No classes assigned yet">Admin assigns your grades and courses. Then your classes appear here.</Empty>
      </Card>
    );
  const group = groups.find((g) => g.key === param(sp.class)) ?? groups[0]!;
  const sheet = await api<Sheet>(
    `/v1/attendance/sheet${qs({ grade: group.grade, courseId: group.courseId, subject: group.subject, start: param(sp.start) })}`,
    "staff",
  );
  return (
    <>
      <h1 className="mb-3 flex flex-wrap items-baseline gap-x-3 text-[clamp(1.4rem,2.2vw,1.65rem)] font-normal">
        Mark attendance <span className="text-[12.5px] text-muted">Main menu · {today()}</span>
      </h1>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <ClassTabs classes={groups} active={group.key} href={(k) => `/staff/attendance?class=${encodeURIComponent(k)}`} />
        <StartPicker starts={sheet.starts} value={sheet.start} />
      </div>
      <AttendanceSheet key={`${group.key}${sheet.start}`} sheet={sheet} variant="staff" />
    </>
  );
}
