import { clockLabel } from "@dd/shared/domain";
import type { Metadata } from "next";
import { roomLabel, WeekGrid, type GridBlock } from "@/components/timetable/WeekGrid";
import { Card, Empty, Pill } from "@/components/ui/kit";
import { api } from "@/lib/api";
import { requireStaff } from "@/lib/portal";

export const metadata: Metadata = { title: "Timetable" };

/** The teacher's own time blocks, as the API gives them. `today` is the weekday in India (0 = Sunday). */
type MyTimetable = {
  today: number;
  todayDate: string;
  changes: { type: "MOVED" | "HOLIDAY" | "COVER"; slotId: string; date: string; label: string; time: string; newDate: string | null; newTime: string | null; other: string | null; takingIt: boolean }[];
  slots: { id: string; day: number; startTime: string; endTime: string; room: string | null; classKey: string; title: string; gradeLabel: string; studentCount: number }[];
};

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const dayLabel = (d: string) => new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

/** Design: the teacher's weekly timetable. Each class time is a green block; today's column is marked. */
export default async function StaffTimetablePage() {
  await requireStaff("/staff/timetable");
  const d = await api<MyTimetable>("/v1/me/timetable");

  // The grid shows this week. An approved holiday or move on a class's date this week replaces its usual block;
  // changes on later weeks are listed in the card below.
  const shift = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const weekStart = shift(d.todayDate, -d.today);
  const weekEnd = shift(weekStart, 6);
  const inWeek = (iso: string) => iso >= weekStart && iso <= weekEnd;
  const dayOf = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
  const changed = (slotId: string, iso: string) => d.changes.some((c) => c.slotId === slotId && c.date === iso && (c.type === "HOLIDAY" || c.type === "MOVED"));
  const moved: GridBlock[] = d.changes.flatMap((c) => {
    if (c.type === "COVER" && c.takingIt && inWeek(c.date)) {
      const [start, end] = c.time.split("–");
      if (!start || !end) return [];
      return [{ id: `cover-${c.slotId}-${c.date}`, day: dayOf(c.date), startTime: start, endTime: end, room: null, title: `${c.label} · covering`, detail: dayLabel(c.date) }];
    }
    if (c.type === "HOLIDAY" && inWeek(c.date)) {
      const [start, end] = c.time.split("–");
      if (!start || !end) return [];
      return [{ id: `holiday-${c.slotId}-${c.date}`, day: dayOf(c.date), startTime: start, endTime: end, room: null, title: `${c.label} · holiday`, detail: dayLabel(c.date) }];
    }
    if (c.type === "MOVED" && c.newDate && c.newTime && inWeek(c.newDate)) {
      const [start, end] = c.newTime.split("–");
      if (!start || !end) return [];
      return [{ id: `moved-${c.slotId}-${c.date}`, day: dayOf(c.newDate), startTime: start, endTime: end, room: null, title: `${c.label} · moved`, detail: dayLabel(c.newDate) }];
    }
    return [];
  });
  const usual = d.slots.filter((s) => !changed(s.id, shift(weekStart, s.day)));
  const blocks: GridBlock[] = [...usual.map((s) => ({ id: s.id, day: s.day, startTime: s.startTime, endTime: s.endTime, room: s.room, title: s.title, detail: s.gradeLabel })), ...moved];
  const classes = new Set(d.slots.map((s) => s.classKey)).size;
  const sorted = [...d.slots].sort((a, b) => DAY_ORDER.indexOf(a.day) - DAY_ORDER.indexOf(b.day) || a.startTime.localeCompare(b.startTime));

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <h1 className="flex flex-wrap items-baseline gap-x-3 text-[clamp(1.4rem,2.2vw,1.65rem)] font-normal">
          Timetable <span className="text-[12.5px] text-muted">Main menu</span>
        </h1>
        {d.slots.length > 0 && (
          <p className="text-[12.5px] text-muted">
            {d.slots.length} time{d.slots.length === 1 ? "" : "s"} a week · {classes} class{classes === 1 ? "" : "es"}
          </p>
        )}
      </div>

      {d.slots.length === 0 ? (
        <Card>
          <Empty title="Your timetable isn't set yet">The admin sets the days and times for each of your classes. They appear here once it&rsquo;s done.</Empty>
        </Card>
      ) : (
        <div className="grid gap-3">
          <Card pad={false}>
            <div className="py-3">
              <WeekGrid blocks={blocks} today={d.today} />
            </div>
          </Card>

          {d.changes.length > 0 && (
            <Card title="Changes approved by admin">
              <ul className="divide-y divide-line">
                {d.changes.map((c, i) => (
                  <li key={`${c.type}-${c.date}-${c.time}-${i}`} className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[120px_minmax(0,1fr)] sm:items-start">
                    <p className="text-[14px] text-ink-soft">{dayLabel(c.date)}</p>
                    <div className="text-[14px]">
                      <span className="font-medium">{c.label}</span> <span className="text-muted">{c.time}</span>
                      <span className="block text-[13px] text-ink-soft">
                        {c.type === "HOLIDAY" && "Holiday. No class this day."}
                        {c.type === "MOVED" && `Moved to ${c.newDate ? dayLabel(c.newDate) : ""}, ${c.newTime ?? ""}`}
                        {c.type === "COVER" && c.other}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card title="Every class, day by day">
            <ul className="divide-y divide-line">
              {DAY_ORDER.filter((day) => d.slots.some((s) => s.day === day)).map((day) => (
                <li key={day} className="grid gap-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-[120px_minmax(0,1fr)] sm:items-start">
                  <p className={day === d.today ? "text-[14px] font-semibold text-brand-deep" : "text-[14px] text-ink-soft"}>
                    {DAY_LONG[day]}
                    {day === d.today && (
                      <span className="ml-2 align-middle">
                        <Pill tone="green">Today</Pill>
                      </span>
                    )}
                  </p>
                  <ul className="grid gap-2">
                    {sorted
                      .filter((s) => s.day === day)
                      .map((s) => (
                        <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px]">
                          <span className="tabular-nums text-ink-soft">
                            {clockLabel(s.startTime)} – {clockLabel(s.endTime)}
                          </span>
                          <span className="font-medium">{s.title}</span>
                          <span className="text-muted">
                            {s.gradeLabel}
                            {roomLabel(s.room) ? ` · ${roomLabel(s.room)}` : ""}
                          </span>
                        </li>
                      ))}
                  </ul>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
    </>
  );
}
