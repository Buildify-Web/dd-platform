"use client";

import type { AttendanceStatus } from "@dd/shared/domain";
import { useMemo, useState } from "react";
import { useAction } from "@/components/ui/client";
import { Avatar, btn, Card, cx, Pill, StatCard } from "@/components/ui/kit";
import { saveAttendance } from "@/lib/actions";

/** One class (grade · course · subject) on one day, at one start time. Only Present and Absent can be chosen. */
export type Sheet = {
  date: string;
  grade: string;
  gradeLabel: string;
  courseId: string | null;
  courseName: string;
  subject: string;
  /** The start time this sheet is for ("" when the class has no timetable that day). */
  start: string;
  /** Every start time the class has on this weekday. */
  starts: string[];
  /** Set when this class is a holiday, or moved to another date, on this day. Marking is blocked then. */
  dayStatus?: { kind: "HOLIDAY" } | { kind: "MOVED"; newDate: string; newStart: string; newEnd: string } | null;
  rows: {
    studentId: string;
    name: string;
    rollNo: number | null;
    status: AttendanceStatus | null;
    saved: boolean;
    source: string;
    /** "Approved leave" / "Leave applied" when the student is on leave; shown as a badge, never as a choice. */
    leave: string | null;
  }[];
};

type Mark = "PRESENT" | "ABSENT";

const LABEL: Record<Mark, string> = { PRESENT: "Present", ABSENT: "Absent" };
const SHORT: Record<Mark, string> = { PRESENT: "P", ABSENT: "A" };
const ON: Record<Mark, string> = { PRESENT: "bg-brand text-white", ABSENT: "bg-absent text-ink" };
const ON_STAFF: Record<Mark, string> = { PRESENT: "bg-brand text-white", ABSENT: "bg-danger text-white" };

/** Only a real Present or Absent mark is kept in the sheet's state. Leave and "not marked" start empty. */
const asMark = (s: AttendanceStatus | null): Mark | null => (s === "PRESENT" || s === "ABSENT" ? s : null);

/**
 * Mark attendance for one class at one start time. RFID taps are pre-filled Present. Approved leave shows as a
 * badge and the student can still be marked. Only changed rows are sent. Changing a saved mark is a correction
 * (audited). Parents are notified when a child is marked Absent.
 */
/** Shown instead of the sheet when the class is a holiday or has been moved on this day. */
function DayBlocked({ day, date }: { day: NonNullable<Sheet["dayStatus"]>; date: string }) {
  return (
    <Card>
      <Pill tone={day.kind === "HOLIDAY" ? "red" : "sun"}>{day.kind === "HOLIDAY" ? "Holiday" : "Moved"}</Pill>
      <p className="mt-3 text-[14px]">
        {day.kind === "HOLIDAY"
          ? `This class is a holiday on ${date}. Attendance is not taken for it.`
          : `This class has been moved from ${date} to ${day.newDate}, ${day.newStart}–${day.newEnd}. Take attendance on that date.`}
      </p>
    </Card>
  );
}

export function AttendanceSheet({ sheet, variant, filters }: { sheet: Sheet; variant: "admin" | "staff"; filters?: React.ReactNode }) {
  const initial = useMemo(() => Object.fromEntries(sheet.rows.map((r) => [r.studentId, asMark(r.status)])) as Record<string, Mark | null>, [sheet.rows]);
  const [marks, setMarks] = useState(initial);
  // Admin: a saved mark stays locked until its Edit button is pressed.
  const [editing, setEditing] = useState<Record<string, boolean>>({});
  const [pending, run] = useAction();
  const options: Mark[] = ["PRESENT", "ABSENT"];
  const leaveIds = useMemo(() => new Set(sheet.rows.filter((r) => r.leave).map((r) => r.studentId)), [sheet.rows]);

  const count = (s: Mark | null) => sheet.rows.filter((r) => marks[r.studentId] === s).length;
  const onLeave = sheet.rows.filter((r) => r.leave).length;
  const notMarked = sheet.rows.filter((r) => !marks[r.studentId] && !r.leave).length;
  const changed = sheet.rows.filter((r) => marks[r.studentId] && (marks[r.studentId] !== asMark(r.status) || !r.saved));
  // "Mark the rest" skips students on leave; they keep their badge.
  const markRest = () => setMarks((m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v ?? (leaveIds.has(k) ? null : "PRESENT")])) as typeof m);

  const save = () =>
    run(
      () =>
        saveAttendance({
          date: sheet.date,
          grade: sheet.grade,
          courseId: sheet.courseId ?? undefined,
          subject: sheet.subject,
          start: sheet.start,
          entries: changed.map((r) => ({ studentId: r.studentId, status: marks[r.studentId]! })),
        }),
      {
        success: (d) => `Attendance saved for ${d.saved} student${d.saved === 1 ? "" : "s"}${d.corrections ? ` (${d.corrections} correction${d.corrections > 1 ? "s" : ""} logged)` : ""}.`,
        onOk: () => setEditing({}),
      },
    );

  const statusControl = (id: string) => (
    <div role="radiogroup" aria-label="Attendance" className="inline-flex rounded-full bg-soft p-1">
      {options.map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={marks[id] === s}
          aria-label={LABEL[s]}
          onClick={() => setMarks((m) => ({ ...m, [id]: s }))}
          className={cx(
            "h-8 rounded-full text-[12.5px] transition-colors",
            variant === "admin" ? "px-3.5 sm:px-4" : "w-11 font-medium",
            marks[id] === s ? (variant === "admin" ? ON[s] : ON_STAFF[s]) : "text-muted hover:text-ink",
          )}
        >
          {variant === "admin" ? LABEL[s] : SHORT[s]}
        </button>
      ))}
    </div>
  );

  if (variant === "admin")
    return (
      <>
        <Card className="mb-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            {filters}
            <button type="button" className={btn.white} disabled={!notMarked} onClick={markRest}>
              Mark all unmarked present
            </button>
          </div>
        </Card>
        <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard tone="green" label="Present" value={count("PRESENT")} />
          <StatCard label="Absent" value={count("ABSENT")} />
          <StatCard tone="sun" label="On leave" value={onLeave} />
          <StatCard label="Not marked" value={notMarked} />
        </div>
        <Card pad={false}>
          {sheet.rows.length === 0 ? (
            <p className="p-8 text-center text-[14px] text-muted">No active students enrolled in this class.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-[13.5px]">
                <thead>
                  <tr className="text-[12px] text-muted">
                    <th className="border-b border-line px-4 py-3 font-normal sm:pl-5">Student</th>
                    <th className="border-b border-line px-4 py-3 font-normal">RFID / source</th>
                    <th className="border-b border-line px-4 py-3 font-normal">Leave</th>
                    <th className="border-b border-line px-4 py-3 font-normal sm:pr-5">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {sheet.rows.map((r) => (
                    <tr key={r.studentId}>
                      <td className="border-b border-line px-4 py-3 sm:pl-5">
                        <span className="flex items-center gap-3">
                          <Avatar name={r.name} size={30} />
                          <span>
                            <span className="block text-[14px]">{r.name}</span>
                            <span className="block text-[12px] text-muted">{r.rollNo ? `Roll ${String(r.rollNo).padStart(2, "0")}` : "No roll number"}</span>
                          </span>
                        </span>
                      </td>
                      <td className="border-b border-line px-4 py-3 text-ink-soft">{r.source}</td>
                      <td className="border-b border-line px-4 py-3">{r.leave && <Pill tone={r.leave === "Approved leave" ? "cream" : "blue"}>{r.leave}</Pill>}</td>
                      <td className="border-b border-line px-4 py-3 sm:pr-5">
                        {r.saved && !editing[r.studentId] ? (
                          <span className="flex items-center gap-2">
                            <div inert className="opacity-60">
                              {statusControl(r.studentId)}
                            </div>
                            <button type="button" className={btn.white} onClick={() => setEditing((e) => ({ ...e, [r.studentId]: true }))}>
                              Edit
                            </button>
                          </span>
                        ) : (
                          <span className="flex items-center gap-2">
                            {statusControl(r.studentId)}
                            {r.saved ? (
                              <button
                                type="button"
                                className={btn.white}
                                onClick={() => {
                                  setMarks((m) => ({ ...m, [r.studentId]: asMark(r.status) }));
                                  setEditing((e) => ({ ...e, [r.studentId]: false }));
                                }}
                              >
                                Cancel
                              </button>
                            ) : (
                              <button type="button" className={btn.white} disabled title="Mark and save this student first">
                                Edit
                              </button>
                            )}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
            <p className="text-[12.5px] text-muted">Students not marked by the deadline → reminder to the teacher and admin.</p>
            <div className="flex gap-2">
              <button type="button" className={btn.white} disabled={pending || !changed.length} onClick={() => setMarks(initial)}>
                Cancel
              </button>
              <button type="button" className={btn.dark} disabled={pending || !changed.length} onClick={() => void save()}>
                {pending && <span className="spinner" />}
                Save attendance
              </button>
            </div>
          </div>
        </Card>
      </>
    );

  if (sheet.dayStatus) return <DayBlocked day={sheet.dayStatus} date={sheet.date} />;
  return (
    <>
      <Card pad={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
          <p className="text-[12.5px] text-muted">Students who tapped their RFID card are already marked Present. Change anything before saving.</p>
          <button type="button" onClick={markRest} className="text-[13.5px] font-medium text-brand hover:underline" disabled={!notMarked}>
            Mark the rest present
          </button>
        </div>
        {sheet.rows.length === 0 ? (
          <p className="p-8 text-center text-[14px] text-muted">No active students in this class yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {sheet.rows.map((r) => (
              <li key={r.studentId} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                <Avatar name={r.name} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium">{r.name}</span>
                  <span className="block truncate text-[12px] text-muted">{r.source}</span>
                  {r.leave && <Pill tone={r.leave === "Approved leave" ? "cream" : "blue"} className="mt-1">{r.leave}</Pill>}
                </span>
                {statusControl(r.studentId)}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <div className="sticky bottom-3 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[18px] bg-ink px-4 py-3.5 text-white shadow-[0_18px_40px_-20px_rgba(23,38,15,.7)] sm:px-5">
        <p className="text-[13.5px] text-white/80">
          <span className="font-semibold text-white">{count("PRESENT")} present</span> · {count("ABSENT")} absent · {onLeave} on leave · {notMarked} not marked
        </p>
        <button type="button" className={btn.sun} disabled={pending || !changed.length} onClick={() => void save()}>
          {pending && <span className="spinner" />}
          Save attendance
        </button>
      </div>
    </>
  );
}
