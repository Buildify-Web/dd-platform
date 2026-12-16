import { clockLabel } from "@dd/shared/domain";
import { FilterSelect } from "@/components/ui/client";
import { labelCls } from "@/components/ui/kit";

/**
 * Class start-time picker. Lists the class's start times on the chosen day (from the timetable). Changing it
 * reloads the sheet for that start time, so each start time has its own marks.
 */
export function StartPicker({ starts, value, clear = [] }: { starts: string[]; value: string; clear?: string[] }) {
  return (
    <div>
      <p className={labelCls}>Class time</p>
      {starts.length === 0 ? (
        <p className="flex h-10 items-center text-[13.5px] text-muted">Not timetabled on this day</p>
      ) : (
        <FilterSelect name="start" label="Class time" className="w-[150px]" clear={clear} value={value} options={starts.map((s) => ({ value: s, label: clockLabel(s) }))} />
      )}
    </div>
  );
}
