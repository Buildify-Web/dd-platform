"use client";

import { useMemo, useState } from "react";
import { GRADES, gradeLabel, type Grade } from "@dd/shared/domain";
import { ITrash } from "@/components/portal/icons";
import { WeekGrid, type GridBlock } from "@/components/timetable/WeekGrid";
import { useAction } from "@/components/ui/client";
import { btn, Card, cx, inputBase } from "@/components/ui/kit";
import { ChoiceBox, Step } from "@/components/ui/steps";
import { saveClassTimetable, type TimingInput } from "@/lib/actions";
import type { ClassInfo } from "@/lib/portal";

/** Monday first, the order a school week is read in. */
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** A timing being edited. `id` only keys the row. */
type Timing = TimingInput & { id: number };

const byWeek = (days: number[]) => [...days].sort((a, b) => WEEK.indexOf(a) - WEEK.indexOf(b));

/** A class's saved slots, grouped into timings: the same start, end and room on several days is one timing. */
function timingsOf(c: ClassInfo): TimingInput[] {
  const groups = new Map<string, TimingInput>();
  for (const s of c.slots) {
    const k = `${s.startTime}|${s.endTime}|${s.room ?? ""}`;
    const g = groups.get(k) ?? { days: [], startTime: s.startTime, endTime: s.endTime, room: s.room ?? "" };
    g.days.push(s.day);
    groups.set(k, g);
  }
  return [...groups.values()].map((g) => ({ ...g, days: byWeek(g.days) })).sort((a, b) => a.startTime.localeCompare(b.startTime));
}

/** Two sets of timings are the same when every timing has the same days, times and room. */
const signature = (ts: TimingInput[]) =>
  ts
    .map((t) => JSON.stringify([byWeek(t.days), t.startTime, t.endTime, t.room.trim()]))
    .sort()
    .join("\n");

/** What's wrong with one timing, or null when it can be saved. Blank new rows aren't called wrong yet. */
function problemWith(t: TimingInput): string | null {
  if (!t.startTime && !t.endTime && !t.days.length) return null;
  if (!t.days.length) return "Pick the days.";
  if (!t.startTime || !t.endTime) return "Set the start and end times.";
  if (t.endTime <= t.startTime) return "The class must end after it starts.";
  return null;
}

const plain = (rows: Timing[]): TimingInput[] => rows.map(({ days, startTime, endTime, room }) => ({ days, startTime, endTime, room }));
const newTiming = (): Timing => ({ id: Math.random(), days: [], startTime: "", endTime: "", room: "" });

/**
 * Admin: the teacher's timetable, set in three steps. Pick a grade, then a subject in that grade, then
 * the subject's timings: the days it is taught, the times and the room. Saving replaces that subject's
 * timings in one go, and the server refuses a timing that clashes with another class the teacher teaches.
 */
export function TimetableEditor({ staffId, classes }: { staffId: string; classes: ClassInfo[] }) {
  const grades = useMemo(() => GRADES.filter((g) => classes.some((c) => c.grade === g)), [classes]);
  const [grade, setGrade] = useState<Grade | null>(grades[0] ?? null);
  const [key, setKey] = useState<string | null>(null);
  const [rows, setRows] = useState<Timing[]>([]);
  const [pending, run] = useAction();
  if (!classes.length) return null;

  const subjects = classes.filter((c) => c.grade === grade);
  const selected = classes.find((c) => c.key === key) ?? null;
  const saved = selected ? timingsOf(selected) : [];
  const dirty = !!selected && signature(plain(rows)) !== signature(saved);
  const allValid = rows.every((r) => !problemWith(r)) && rows.every((r) => r.days.length && r.startTime && r.endTime);

  const blocks: GridBlock[] = classes.flatMap((c) =>
    c.slots.map((s) => ({ id: s.id, day: s.day, startTime: s.startTime, endTime: s.endTime, room: s.room, title: c.subject || c.courseName, detail: c.label })),
  );

  const chooseGrade = (g: Grade) => {
    setGrade(g);
    setKey(null);
    setRows([]);
  };
  const chooseSubject = (c: ClassInfo) => {
    setKey(c.key);
    setRows(timingsOf(c).map((t) => ({ ...t, id: Math.random() })));
  };
  const update = (id: number, patch: Partial<TimingInput>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const toggleDay = (id: number, day: number) =>
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, days: r.days.includes(day) ? r.days.filter((d) => d !== day) : byWeek([...r.days, day]) } : r)));
  const remove = (id: number) => setRows((rs) => rs.filter((r) => r.id !== id));

  const save = () => {
    if (!selected || !allValid) return;
    const body = plain(rows);
    void run(() => saveClassTimetable(staffId, selected.key, body), {
      success: body.length ? `Timetable saved for ${selected.label}.` : `${selected.label} is off the timetable.`,
    });
  };

  return (
    <Card title="Timetable" action={<span className="text-[12px] text-muted">Shown on the teacher&rsquo;s dashboard and timetable page</span>} pad={false}>
      <div className="border-b border-line py-3">
        <WeekGrid blocks={blocks} />
      </div>

      <div className="grid gap-6 p-4 sm:p-5">
        <Step n={1} title="Choose the grade">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {grades.map((g) => (
              <ChoiceBox key={g} selected={g === grade} onClick={() => chooseGrade(g)}>
                {gradeLabel(g)}
              </ChoiceBox>
            ))}
          </div>
        </Step>

        <Step n={2} title="Choose the subject" disabled={!grade}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {subjects.map((c) => {
              const n = c.slots.length;
              return (
                <ChoiceBox key={c.key} selected={c.key === key} onClick={() => chooseSubject(c)} sub={n ? `${n} class${n === 1 ? "" : "es"} a week` : "Not on the timetable"}>
                  {c.subject || c.courseName}
                </ChoiceBox>
              );
            })}
          </div>
        </Step>

        <Step n={3} title={selected ? `Timings for ${selected.label}` : "Set the timings"} disabled={!selected}>
          {selected && (
            <div className="grid gap-3">
              {rows.length === 0 && <p className="rounded-xl bg-cream px-4 py-3 text-[13.5px] text-ink-soft">No timings yet. Add one to put this subject on the timetable.</p>}

              {rows.map((r, i) => {
                const problem = problemWith(r);
                return (
                  <div key={r.id} className="rounded-2xl border border-line p-3.5">
                    <div className="flex flex-wrap items-end gap-3">
                      <fieldset className="grid gap-1.5">
                        <legend className="mb-1.5 text-[12px] text-ink-soft">Days</legend>
                        <div className="flex gap-1.5">
                          {WEEK.map((d) => {
                            const on = r.days.includes(d);
                            return (
                              <button
                                key={d}
                                type="button"
                                aria-pressed={on}
                                aria-label={`${DAY_LONG[d]} in timing ${i + 1}`}
                                onClick={() => toggleDay(r.id, d)}
                                className={cx("h-9 w-9 rounded-full text-[12.5px] font-medium transition-colors", on ? "bg-brand text-white" : "bg-soft text-muted hover:text-ink")}
                              >
                                {DAY_SHORT[d]}
                              </button>
                            );
                          })}
                        </div>
                      </fieldset>

                      <label className="grid gap-1.5 text-[12px] text-ink-soft">
                        Starts
                        <input type="time" value={r.startTime} onChange={(e) => update(r.id, { startTime: e.target.value })} className={cx(inputBase, "h-10 w-[128px] px-3")} />
                      </label>
                      <label className="grid gap-1.5 text-[12px] text-ink-soft">
                        Ends
                        <input type="time" value={r.endTime} onChange={(e) => update(r.id, { endTime: e.target.value })} className={cx(inputBase, "h-10 w-[128px] px-3")} />
                      </label>
                      <label className="grid gap-1.5 text-[12px] text-ink-soft">
                        Room
                        <input placeholder="Room 1" maxLength={30} value={r.room} onChange={(e) => update(r.id, { room: e.target.value })} className={cx(inputBase, "h-10 w-[140px] px-3")} />
                      </label>
                      <button type="button" aria-label={`Remove timing ${i + 1}`} onClick={() => remove(r.id)} className={cx(btn.iconDanger, "mb-0.5")}>
                        <ITrash className="size-4" />
                      </button>
                    </div>
                    {problem && <p className="mt-2.5 text-[12.5px] text-danger-ink">{problem}</p>}
                  </div>
                );
              })}

              <div>
                <button type="button" onClick={() => setRows((rs) => [...rs, newTiming()])} className="h-10 rounded-full border border-dashed border-line-2 px-4 text-[13.5px] text-ink-soft transition-colors hover:border-brand hover:text-ink">
                  + Add timing
                </button>
              </div>

              <div className="mt-1 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                <p className="text-[12.5px] text-muted">Saving replaces this subject&rsquo;s timings. Leave all timings out to take it off the timetable.</p>
                <div className="flex gap-2">
                  <button type="button" className={btn.white} disabled={!dirty || pending} onClick={() => setRows(saved.map((t) => ({ ...t, id: Math.random() })))}>
                    Discard
                  </button>
                  <button type="button" className={btn.dark} disabled={!dirty || pending || !allValid} onClick={save}>
                    {pending && <span className="spinner" />}
                    Save timetable
                  </button>
                </div>
              </div>
            </div>
          )}
        </Step>
      </div>
    </Card>
  );
}
