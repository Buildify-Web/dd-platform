import { clockLabel } from "@dd/shared/domain";
import { DateFilter } from "@/components/ui/DateFilter";
import { btn, Card, cx, Empty, inputCls, Pager, Pill } from "@/components/ui/kit";
import Link from "next/link";
import { api, qs } from "@/lib/api";
import { CoverPicker } from "./CoverPicker";

type Slot = { id: string; day: number; startTime: string; endTime: string; room: string | null; title: string; gradeLabel: string };
type Timetable = {
  date: string;
  weekday: number;
  staff: { id: string; name: string; slots: Slot[] }[];
  covers: { slotId: string; staffId: string; staffName: string }[];
  onLeave: string[];
  classDays: { slotId: string; kind: "POSTPONE" | "PREPONE" | "CANCEL"; newDate: string | null; newStart: string | null; newEnd: string | null }[];
};

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const longDate = (date: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
const byDayTime = (a: Slot, b: Slot) => DAY_ORDER.indexOf(a.day) - DAY_ORDER.indexOf(b.day) || a.startTime.localeCompare(b.startTime);

/**
 * Admin time table: for the chosen date, who takes each class (the usual tutor, or a cover for that one day when the
 * tutor is on leave), and every tutor's week as a grid with a name search.
 */
export async function AdminTimetable({ date, highlightSlot, query = "", page = 1, size = 10 }: { date: string; highlightSlot?: string; query?: string; page?: number; size?: number }) {
  const d = await api<Timetable>(`/v1/timetable?date=${date}`, "admin");
  const covers = new Map(d.covers.map((c) => [c.slotId, c]));
  const classDays = new Map(d.classDays.map((c) => [c.slotId, c]));
  const onLeave = new Set(d.onLeave);
  const options = d.staff.map((s) => ({ id: s.id, name: s.name }));
  const todays = d.staff
    .flatMap((s) => s.slots.filter((sl) => sl.day === d.weekday).map((sl) => ({ ...sl, tutorId: s.id, tutorName: s.name })))
    .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.tutorName.localeCompare(b.tutorName));
  const q = query.trim().toLowerCase();
  const matching = d.staff.filter((s) => !q || s.name.toLowerCase().includes(q));
  const current = Math.min(page, Math.max(1, Math.ceil(matching.length / size)));
  const shownStaff = matching.slice((current - 1) * size, current * size);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <h1 className="flex flex-wrap items-baseline gap-x-3 text-[clamp(1.4rem,2.2vw,1.65rem)] font-normal">
          Time table <span className="text-[12.5px] text-muted">System</span>
        </h1>
        <DateFilter id="timetable-date" value={date} label="Date" />
      </div>

      <div className="grid gap-3">
        <Card title={`Who takes each class · ${DAY_LONG[d.weekday]}, ${longDate(date)}`}>
          {highlightSlot && (
            <p className="mb-3 rounded-xl bg-sun-soft px-4 py-3 text-[13.5px]">
              Pick the alternative tutor for the highlighted class. The cancel request closes once you set one.
            </p>
          )}
          {todays.length === 0 ? (
            <Empty title="No classes on this day">Nothing is on the timetable for {DAY_LONG[d.weekday]}s.</Empty>
          ) : (
            <div className="-mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
              <table className="w-full min-w-[760px] border-separate border-spacing-0 text-[13px]">
                <thead>
                  <tr>
                    {["Time", "Class", "Usual tutor", "Taking it today", "Status"].map((h) => (
                      <th key={h} className="border-b border-line px-3 py-2 text-left text-[12px] font-medium text-muted">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {todays.map((sl) => {
                    const cover = covers.get(sl.id) ?? null;
                    const cls = classDays.get(sl.id);
                    const flagged = !!cover || sl.id === highlightSlot;
                    return (
                      <tr key={sl.id} className={flagged ? "bg-sun-soft" : ""}>
                        <td className="whitespace-nowrap border-b border-line px-3 py-2.5 align-middle tabular-nums text-ink-soft">
                          {clockLabel(sl.startTime)} – {clockLabel(sl.endTime)}
                        </td>
                        <td className="border-b border-line px-3 py-2.5 align-middle">
                          <span className="font-medium">{sl.title}</span> <span className="text-muted">{sl.gradeLabel}</span>
                        </td>
                        <td className="border-b border-line px-3 py-2.5 align-middle">{sl.tutorName}</td>
                        <td className="border-b border-line px-3 py-2.5 align-middle">
                          <CoverPicker slotId={sl.id} date={date} tutorId={sl.tutorId} options={options} coverStaffId={cover?.staffId ?? null} approve={sl.id === highlightSlot} />
                        </td>
                        <td className="border-b border-line px-3 py-2.5 align-middle">
                          <span className="flex flex-wrap gap-1.5">
                            {onLeave.has(sl.tutorId) && <Pill tone="red">Tutor on leave</Pill>}
                            {cls && (cls.kind === "CANCEL" ? <Pill tone="red">Holiday</Pill> : <Pill tone="sun">Moved to {cls.newDate} {cls.newStart}</Pill>)}
                            {cover ? <Pill tone="sun">Covered by {cover.staffName}</Pill> : <Pill>Usual tutor</Pill>}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card
          title="Every tutor's timetable"
          action={
            <form action="/admin/timetable" method="get" className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="date" value={date} />
              <input name="q" defaultValue={query} placeholder="Search tutor" aria-label="Search tutor" className={cx(inputCls, "sm:w-56")} />
              <button type="submit" className={btn.white}>
                Search
              </button>
            </form>
          }
        >
          {d.staff.length === 0 ? (
            <Empty title="No tutors yet">Tutors appear here once they are on the staff list.</Empty>
          ) : shownStaff.length === 0 ? (
            <Empty title="No tutor matches">Try another name.</Empty>
          ) : (
            <div className="-mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
              <table className="w-full min-w-[860px] border-separate border-spacing-0 text-[13px]">
                <thead>
                  <tr>
                    <th className="sticky left-0 z-10 bg-white px-3 py-2 text-left text-[12px] font-medium text-muted">Tutor</th>
                    {DAY_ORDER.map((day) => (
                      <th key={day} className={cx("px-2 py-2 text-left text-[12px] font-medium", day === d.weekday ? "text-brand-deep" : "text-muted")}>
                        {DAY_LONG[day]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shownStaff.map((s) => (
                    <tr key={s.id} className="align-top">
                      <td className="sticky left-0 z-10 border-t border-line bg-white px-3 py-2">
                        <p className="font-semibold">{s.name}</p>
                        {onLeave.has(s.id) && (
                          <span className="mt-1 inline-block">
                            <Pill tone="red">On leave</Pill>
                          </span>
                        )}
                      </td>
                      {DAY_ORDER.map((day) => (
                        <td key={day} className="min-w-[120px] border-t border-line px-2 py-2">
                          <div className="grid gap-1.5">
                            {[...s.slots].filter((sl) => sl.day === day).sort(byDayTime).map((sl) => {
                              const cover = covers.get(sl.id);
                              return (
                                <div key={sl.id} className={cx("rounded-lg px-2 py-1.5", cover ? "bg-sun-soft" : "bg-ok-tint")}>
                                  <p className="text-[11.5px] tabular-nums text-ink-soft">
                                    {clockLabel(sl.startTime)} – {clockLabel(sl.endTime)}
                                  </p>
                                  <p className="text-[12.5px] font-medium leading-snug">{sl.title}</p>
                                  <p className="text-[11.5px] text-muted">
                                    {sl.gradeLabel}
                                    {sl.room ? ` · ${sl.room}` : ""}
                                  </p>
                                  {cover && <p className="text-[11.5px] text-ink">Covered by {cover.staffName}</p>}
                                </div>
                              );
                            })}
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {matching.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
              <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
                Show
                {[5, 10, 15].map((n) => (
                  <Link key={n} href={`/admin/timetable${qs({ date, q: query, size: n, page: "" })}`} className={cx("rounded-full border px-3 py-1 text-[12.5px]", n === size ? "border-ink bg-ink text-white" : "border-line-2 bg-white text-ink-soft")}>
                    {n}
                  </Link>
                ))}
                per page
              </div>
              <Pager page={current} pageSize={size} total={matching.length} href={(p) => `/admin/timetable${qs({ date, q: query, size, page: p === 1 ? "" : p })}`} />
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
