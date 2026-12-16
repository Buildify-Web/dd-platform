import { istDate } from "@dd/shared/domain";
import type { Metadata } from "next";
import { AttendanceSheet, type Sheet } from "@/components/teaching/AttendanceSheet";
import { ClassPicker } from "@/components/teaching/ClassPicker";
import { StaffAttendanceSheet, type StaffRow } from "@/components/teaching/StaffAttendanceSheet";
import { StartPicker } from "@/components/teaching/StartPicker";
import { ParamSegmented } from "@/components/ui/client";
import { DateFilter } from "@/components/ui/DateFilter";
import { labelCls, PageHeader } from "@/components/ui/kit";
import { api, param, qs, type SearchParams } from "@/lib/api";
import { classOptions, getMeta, pickFromParams, requireAdmin } from "@/lib/portal";

export const metadata: Metadata = { title: "Mark attendance" };

/**
 * Design: "Mark attendance" (Academics / Attendance / Mark). Admin picks a grade and subject (a class), then the
 * class's start time for the day. Attendance is kept per class and start time. Staff attendance is marked by hand
 * on the Staff tab.
 */
export default async function AdminAttendancePage({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin("/admin/attendance");
  const sp = await searchParams;
  const who = param(sp.who) === "staff" ? "staff" : "students";
  const date = param(sp.date) || istDate();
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

  const meta = await getMeta("admin");
  const opts = classOptions(meta, "admin");
  const picked = pickFromParams(opts, param(sp.grade), param(sp.class));
  if (!picked.cls) return <p className="text-[14px] text-muted">No classes are set up yet.</p>;

  const sheet = await api<Sheet>(
    `/v1/attendance/sheet${qs({ date, grade: picked.cls.grade, courseId: picked.cls.courseId, subject: picked.cls.subject, start: param(sp.start) })}`,
  );

  const filters = (
    <div className="flex flex-wrap items-end gap-3">
      {whoTabs}
      <div>
        <label className={labelCls} htmlFor="att-date">
          Date
        </label>
        <DateFilter id="att-date" value={sheet.date} max={istDate()} />
      </div>
      <ClassPicker portal="admin" options={opts} picked={picked} base="/admin/attendance" clear={["start"]} />
      <StartPicker starts={sheet.starts} value={sheet.start} />
    </div>
  );

  return (
    <>
      <PageHeader title="Mark attendance" crumb="Academics / Attendance / Mark" note="RFID taps pre-fill Present. Approved leave shows as a badge. Edit anything before saving." />
      <AttendanceSheet key={`${sheet.date}${picked.cls.key}${sheet.start}`} sheet={sheet} variant="admin" filters={filters} />
    </>
  );
}
