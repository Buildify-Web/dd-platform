import { GRADES, gradeLabel, istDate, sessionLabel } from "@dd/shared/domain";
import type { Metadata } from "next";
import { AttendanceSheet, type Sheet } from "@/components/teaching/AttendanceSheet";
import { StaffAttendanceSheet, type StaffRow } from "@/components/teaching/StaffAttendanceSheet";
import { FilterSelect, ParamSegmented } from "@/components/ui/client";
import { labelCls, PageHeader } from "@/components/ui/kit";
import { api, param, qs, type SearchParams } from "@/lib/api";
import { getMeta, requireAdmin } from "@/lib/portal";
import { courseOptionLabel } from "@/lib/subjects";
import { DateFilter } from "@/components/ui/DateFilter";

export const metadata: Metadata = { title: "Mark attendance" };

/** Design: "Mark attendance" (Academics / Attendance / Mark). Admin can mark any grade. */
export default async function AdminAttendancePage({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin("/admin/attendance");
  const sp = await searchParams;
  const meta = await getMeta("admin");
  const grade = param(sp.grade) || "GRADE_9";
  const courses = meta.courses.filter((c) => c.grades.includes(grade as never));
  const courseId = courses.some((c) => c.id === param(sp.courseId)) ? param(sp.courseId) : "";
  const date = param(sp.date) || istDate();
  const who = param(sp.who) === "staff" ? "staff" : "students";
  // Larger Students / Staff buttons, sized here only so the other segmented controls keep their size.
  const whoTabs = (
    <div className="[&_button]:h-10 [&_button]:px-5 [&_button]:text-[14px]">
      <ParamSegmented name="who" label="Who" value={who} options={[{ value: "students", label: "Students" }, { value: "staff", label: "Staff" }]} />
    </div>
  );
  if (who === "staff") {
    const st = await api<{ date: string; future: boolean; rows: StaffRow[] }>(`/v1/staff-attendance${qs({ date })}`);
    return (
      <>
        <PageHeader title="Mark attendance" crumb="Academics / Attendance / Mark" note="Mark each staff member by hand for the day. Edit a saved mark to correct it." />
        <div className="mb-4 flex flex-wrap items-end gap-3">
          {whoTabs}
          <div>
            <label className={labelCls} htmlFor="att-date">
              Date
            </label>
            <DateFilter id="att-date" value={st.date} max={istDate()} />
          </div>
          <div>
            <p className={labelCls}>Day</p>
            <span className="inline-flex h-10 items-center rounded-full bg-ok-tint px-4 text-[13.5px] font-medium text-brand-deep">
              {new Intl.DateTimeFormat("en-IN", { weekday: "long", timeZone: "UTC" }).format(new Date(`${st.date}T00:00:00Z`))}
            </span>
          </div>
        </div>
        <StaffAttendanceSheet key={st.date} date={st.date} rows={st.rows} future={st.future} />
      </>
    );
  }
  const sheet =await api<Sheet>(`/v1/attendance/sheet${qs({ date, grade, courseId, session: param(sp.session) })}`);

  const filters = (
    <div className="flex flex-wrap items-end gap-3">
        {whoTabs}
        <div>
          <label className={labelCls} htmlFor="att-date">
            Date
          </label>
          <DateFilter id="att-date" value={sheet.date} max={istDate()} />
        </div>
        <div className="w-[170px]">
          <p className={labelCls}>
            Grade <span className="text-danger">*</span>
          </p>
          <FilterSelect name="grade" label="Grade" clear={["courseId", "session"]} value={grade} options={GRADES.map((g) => ({ value: g, label: gradeLabel(g) }))} />
        </div>
        <div className="w-[190px]">
          <p className={labelCls}>
            Course <span className="text-danger">*</span>
          </p>
          <FilterSelect name="courseId" label="Course" value={courseId} options={[{ value: "", label: "All courses" }, ...courses.map((c) => ({ value: c.id, label: courseOptionLabel(c, grade) }))]} />
        </div>
        <div>
          <p className={labelCls}>Session</p>
          {sheet.sessions.length > 1 ? (
            <ParamSegmented name="session" label="Session" value={sheet.session} options={sheet.sessions.map((s) => ({ value: s, label: sessionLabel(s) }))} />
          ) : (
            <p className="flex h-10 items-center text-[13.5px] text-muted">One entry per day</p>
          )}
        </div>
    </div>
  );

  return (
    <>
      <PageHeader title="Mark attendance" crumb="Academics / Attendance / Mark" note="RFID taps pre-fill Present. Edit anything before saving." />
      <AttendanceSheet key={`${sheet.date}${sheet.grade}${sheet.courseId}${sheet.session}`} sheet={sheet} variant="admin" filters={filters} />
    </>
  );
}
