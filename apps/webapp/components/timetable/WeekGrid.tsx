import { clockLabel } from "@dd/shared/domain";
import { cx } from "@/components/ui/kit";

/** One time block to draw: a weekday (0 = Sunday … 6 = Saturday), "16:30" times, a title and a line of detail. */
/** A room as shown: a bare number is a room ("Room 1"), a name is shown as typed. */
export const roomLabel = (room?: string | null) => {
  const r = room?.trim();
  return r ? (/^d+$/.test(r) ? `Room ${r}` : r) : null;
};

export type GridBlock = { id: string; day: number; startTime: string; endTime: string; title: string; detail?: string | null; room?: string | null };

const ROW = 56; // pixels per hour
const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SCHOOL_WEEK = [1, 2, 3, 4, 5, 6]; // Monday to Saturday; Sunday is shown only when a block falls on it.

const mins = (hhmm: string) => {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** Puts blocks that overlap in the same day side by side. Returns each block's column and the columns a day needs. */
function laneLayout(blocks: GridBlock[]) {
  const lane = new Map<string, number>();
  const lanesPerDay = new Map<number, number>();
  for (const day of new Set(blocks.map((b) => b.day))) {
    const sorted = blocks.filter((b) => b.day === day).sort((a, b) => mins(a.startTime) - mins(b.startTime) || mins(a.endTime) - mins(b.endTime));
    const endsAt: number[] = []; // the end time of the last block placed in each column
    for (const b of sorted) {
      let i = endsAt.findIndex((end) => end <= mins(b.startTime));
      if (i < 0) i = endsAt.push(0) - 1;
      endsAt[i] = mins(b.endTime);
      lane.set(b.id, i);
    }
    lanesPerDay.set(day, Math.max(1, endsAt.length));
  }
  return { lane, lanesPerDay };
}

/**
 * A week as a timetable: hours down the side, days across. Each block is a green box at its
 * time, with the subject, the time and the room. Used by the admin's staff page and the teacher's
 * own timetable page, so both read the same.
 */
export function WeekGrid({ blocks, today }: { blocks: GridBlock[]; today?: number }) {
  const used = new Set(blocks.map((b) => b.day));
  const days = [...SCHOOL_WEEK, ...(used.has(0) ? [0] : [])];
  const fromHour = blocks.length ? Math.floor(Math.min(...blocks.map((b) => mins(b.startTime))) / 60) : 8;
  const toHour = blocks.length ? Math.ceil(Math.max(...blocks.map((b) => mins(b.endTime))) / 60) : 18;
  const hours = Math.max(1, toHour - fromHour);
  const bodyHeight = hours * ROW;
  const { lane, lanesPerDay } = laneLayout(blocks);
  const columns = `56px repeat(${days.length}, minmax(132px, 1fr))`;

  return (
    <div className="overflow-x-auto">
      <div style={{ minWidth: 56 + days.length * 132 }}>
        <div className="grid border-b border-line" style={{ gridTemplateColumns: columns }}>
          <div />
          {days.map((d) => (
            <div key={d} className={cx("px-2 py-2.5 text-center text-[13px]", d === today ? "bg-ok-tint font-semibold text-brand-deep" : "text-ink-soft")}>
              {DAY_SHORT[d]}
              {d === today && <span className="block text-[11px] font-normal">Today</span>}
            </div>
          ))}
        </div>
        <div className="grid" style={{ gridTemplateColumns: columns }}>
          <div className="relative" style={{ height: bodyHeight }}>
            {Array.from({ length: hours + 1 }, (_, i) => (
              <span key={i} className="absolute right-2 -translate-y-1/2 text-[11px] whitespace-nowrap text-muted tabular-nums" style={{ top: i * ROW }}>
                {clockLabel(`${fromHour + i}:00`)}
              </span>
            ))}
          </div>
          {days.map((d) => (
            <div key={d} className={cx("relative border-l border-line", d === today && "bg-cream/60")} style={{ height: bodyHeight }}>
              {Array.from({ length: hours }, (_, i) => (
                <div key={i} className="absolute inset-x-0 border-t border-line" style={{ top: i * ROW }} />
              ))}
              {blocks
                .filter((b) => b.day === d)
                .map((b) => {
                  const columnsOfDay = lanesPerDay.get(d) ?? 1;
                  const column = lane.get(b.id) ?? 0;
                  const top = ((mins(b.startTime) - fromHour * 60) / 60) * ROW;
                  const height = Math.max(((mins(b.endTime) - mins(b.startTime)) / 60) * ROW, 30);
                  const tall = height >= 56;
                  const when = `${clockLabel(b.startTime)} – ${clockLabel(b.endTime)}`;
                  return (
                    <div
                      key={b.id}
                      title={`${b.title}, ${DAY_SHORT[d]} ${when}${b.room ? `, ${b.room}` : ""}`}
                      className="absolute overflow-hidden rounded-xl bg-brand px-2.5 py-1.5 text-white shadow-sm"
                      style={{ top: top + 2, height: height - 4, left: `calc(${(column * 100) / columnsOfDay}% + 3px)`, width: `calc(${100 / columnsOfDay}% - 6px)` }}
                    >
                      <p className="truncate text-[12.5px] leading-tight font-semibold">{b.title}</p>
                      {tall ? (
                        <>
                          <p className="truncate text-[11.5px] leading-tight text-white/85">{when}</p>
                          {(b.detail || b.room) && <p className="truncate text-[11px] leading-tight text-white/75">{[b.detail, roomLabel(b.room)].filter(Boolean).join(" · ")}</p>}
                        </>
                      ) : (
                        <p className="truncate text-[11px] leading-tight text-white/85">{when}</p>
                      )}
                    </div>
                  );
                })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
