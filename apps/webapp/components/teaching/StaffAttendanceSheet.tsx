"use client";

import { istDate } from "@dd/shared/domain";
import { useMemo, useState } from "react";
import { useAction } from "@/components/ui/client";
import { btn, Card, cx, Pill, StatCard } from "@/components/ui/kit";
import { saveStaffAttendance } from "@/lib/actions";

type Mark = "PRESENT" | "ABSENT" | "LEAVE";
export type StaffRow = { staffId: string; name: string; status: Mark | null; suggested: Mark | null; saved: boolean; markedByName: string | null; markedAt: string | null; hasClass: boolean; weekday: number };
const DAY_NAME = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const LABEL: Record<Mark, string> = { PRESENT: "Present", ABSENT: "Absent", LEAVE: "Leave" };
const TONE: Record<Mark, "green" | "red" | "sun"> = { PRESENT: "green", ABSENT: "red", LEAVE: "sun" };
/** The chosen segment's colour: green for present, red for absent, yellow for leave. */
const CHOSEN: Record<Mark, string> = { PRESENT: "bg-brand text-white", ABSENT: "bg-danger text-white", LEAVE: "bg-sun text-ink" };
const at = (iso: string) => new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(iso));

/**
 * Admin marks each staff member for the day. A saved mark is locked until Edit is pressed; saving again logs a correction.
 * Approved staff leave is pre-filled as Leave until the day is saved.
 */
export function StaffAttendanceSheet({ date, rows, future }: { date: string; rows: StaffRow[]; future: boolean }) {
  const initial = useMemo(() => Object.fromEntries(rows.map((r) => [r.staffId, r.status ?? r.suggested])) as Record<string, Mark | null>, [rows]);
  const [marks, setMarks] = useState(initial);
  const isToday = date === istDate();
  const isYesterday = date === new Date(Date.parse(`${istDate()}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const isPast = date < istDate();
  const [editing, setEditing] = useState<Record<string, boolean>>({});
  const [pending, run] = useAction();

  const changed = rows.filter((r) => {
    const m = marks[r.staffId];
    return m && (!r.saved || m !== r.status);
  });

  // Counts follow the marks on screen, so they update as the admin changes them.
  const count = (m: Mark | null) => rows.filter((r) => (marks[r.staffId] ?? null) === m).length;

  const save = () =>
    run(
      () => saveStaffAttendance({ date, entries: changed.map((r) => ({ staffId: r.staffId, status: marks[r.staffId]! })) }),
      {
        success: (d) => `Staff attendance saved for ${d.saved} ${d.saved === 1 ? "person" : "people"}${d.corrections ? ` (${d.corrections} correction${d.corrections > 1 ? "s" : ""} logged)` : ""}.`,
        onOk: () => setEditing({}),
      },
    );

  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard tone="green" label="Present" value={count("PRESENT")} />
        <StatCard label="Absent" value={count("ABSENT")} />
        <StatCard tone="sun" label="Leave applied" value={count("LEAVE")} />
        <StatCard label="Not marked" value={count(null)} />
      </div>
      <Card pad={false}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
        <p className="text-[12.5px] text-muted">Mark each staff member for the day. Approved leave is pre-filled. Use Edit to correct a saved mark.</p>
        <button type="button" className={btn.dark} disabled={pending || changed.length === 0 || future} onClick={save}>
          {pending && <span className="spinner" />}
          Save attendance{changed.length ? ` (${changed.length})` : ""}
        </button>
      </div>
      {future && <p className="px-4 py-3 text-[13px] text-danger-ink sm:px-5">Attendance can&rsquo;t be marked for a future date.</p>}
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-[13.5px] text-muted sm:px-5">No staff to mark yet.</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((r) => {
            const m = marks[r.staffId] ?? null;
            const locked = r.saved && !editing[r.staffId];
            return (
              <li
                key={r.staffId}
                title={r.hasClass ? undefined : isToday ? `${r.name} has no classes today` : isYesterday ? `${r.name} had no classes yesterday` : `${r.name} ${isPast ? "had" : "has"} no classes on ${DAY_NAME[r.weekday]}`}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5"
              >
                <div className="min-w-0">
                  <p className="text-[14.5px] font-medium">
                    {r.name}
                    {!r.hasClass && <span className="ml-2 text-[12px] font-normal text-muted">· no classes {isToday ? "today" : isYesterday ? "yesterday" : "on this day"}</span>}
                  </p>
                  <p className="text-[12px] text-muted">
                    {r.saved ? `Saved by ${r.markedByName ?? "admin"}${r.markedAt ? ` · ${at(r.markedAt)}` : ""}` : r.suggested ? "Approved leave · not saved yet" : "Not marked"}
                  </p>
                </div>
                {locked ? (
                  <div className="flex items-center gap-2">
                    {m && <Pill tone={TONE[m]}>{LABEL[m]}</Pill>}
                    <button type="button" className={btn.white} disabled={future} onClick={() => setEditing((e) => ({ ...e, [r.staffId]: true }))}>
                      Edit
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <div
                      role="radiogroup"
                      aria-label={`Attendance for ${r.name}`}
                      title={r.hasClass ? undefined : isToday ? `${r.name} has no classes today` : isYesterday ? `${r.name} had no classes yesterday` : `${r.name} ${isPast ? "had" : "has"} no classes on ${DAY_NAME[r.weekday]}`}
                      className="inline-flex rounded-full bg-soft p-1"
                    >
                      {(["PRESENT", "ABSENT"] as Mark[]).map((s) => (
                        <button
                          key={s}
                          type="button"
                          role="radio"
                          aria-checked={m === s}
                          aria-disabled={future || !r.hasClass}
                          onClick={() => {
                            if (future || !r.hasClass) return;
                            setMarks((x) => ({ ...x, [r.staffId]: s }));
                          }}
                          className={cx("h-8 rounded-full px-3 text-[12.5px] transition-colors", m === s ? CHOSEN[s] : "text-ink-soft", !r.hasClass && "cursor-not-allowed opacity-40")}
                        >
                          {LABEL[s]}
                        </button>
                      ))}
                    </div>
                    {r.saved ? (
                      <button
                        type="button"
                        className={btn.white}
                        onClick={() => {
                          setMarks((x) => ({ ...x, [r.staffId]: r.status }));
                          setEditing((e) => ({ ...e, [r.staffId]: false }));
                        }}
                      >
                        Cancel
                      </button>
                    ) : (
                      <button type="button" className={btn.white} disabled title="Mark and save this person first">
                        Edit
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
    </>
  );
}
