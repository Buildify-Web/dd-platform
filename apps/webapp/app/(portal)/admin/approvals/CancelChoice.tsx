"use client";

import Link from "next/link";
import { ActionButton } from "@/components/ui/client";
import { btn } from "@/components/ui/kit";
import { decideClassDay } from "@/lib/actions";

/** For a cancel request: cancel the class for that day (holiday), or pick an alternative tutor on the timetable. */
export function CancelChoice({ id, date, slotId }: { id: string; date: string; slotId: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <ActionButton
        className={btn.dark}
        action={() => decideClassDay(id, true)}
        success="Class cancelled. It is a holiday for that day."
        confirm={{ title: "Cancel this class for the day?", body: "Attendance is blocked for this class and its students on that date.", confirmLabel: "Cancel the class", danger: true }}
      >
        Cancel the class
      </ActionButton>
      <Link href={`/admin/timetable?date=${date}&slot=${slotId}`} className={btn.white}>
        Alternative staff
      </Link>
    </div>
  );
}
