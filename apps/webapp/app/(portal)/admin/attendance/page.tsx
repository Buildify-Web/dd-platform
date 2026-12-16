import { istDate } from "@dd/shared/domain";
import type { Metadata } from "next";
import { AttendanceSheet, type Sheet } from "@/components/teaching/AttendanceSheet";
import { ClassPicker } from "@/components/teaching/ClassPicker";
import { StartPicker } from "@/components/teaching/StartPicker";
import { PageHeader } from "@/components/ui/kit";
import { DateFilter } from "@/components/ui/DateFilter";
import { labelCls } from "@/components/ui/kit";
import { api, param, qs, type SearchParams } from "@/lib/api";
import { classOptions, getMeta, pickFromParams, requireAdmin } from "@/lib/portal";

export const metadata: Metadata = { title: "Mark attendance" };

/**
 * Design: "Mark attendance" (Academics / Attendance / Mark). Admin picks a grade and subject (a class), then the
 * class's start time for the day. Attendance is kept per class and start time.
 */
export default async function AdminAttendancePage({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin("/admin/attendance");
  const sp = await searchParams;
  const meta = await getMeta("admin");
  const opts = classOptions(meta, "admin");
  const picked = pickFromParams(opts, param(sp.grade), param(sp.class));
  const date = param(sp.date) || istDate();
  if (!picked.cls) return <p className="text-[14px] text-muted">No classes are set up yet.</p>;

  const sheet = await api<Sheet>(
    `/v1/attendance/sheet${qs({ date, grade: picked.cls.grade, courseId: picked.cls.courseId, subject: picked.cls.subject, start: param(sp.start) })}`,
  );

  const filters = (
    <div className="flex flex-wrap items-end gap-3">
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
