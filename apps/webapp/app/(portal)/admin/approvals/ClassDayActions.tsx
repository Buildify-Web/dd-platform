"use client";

import { ActionButton } from "@/components/ui/client";
import { btn } from "@/components/ui/kit";
import { decideClassDay } from "@/lib/actions";

/** Approve / Reject buttons for one class-day request (holiday, postpone or prepone). */
export function ClassDayActions({ id }: { id: string }) {
  return (
    <span className="inline-flex gap-2">
      <ActionButton className={btn.dangerSm} action={() => decideClassDay(id, false)} success="Request rejected. The tutor has been notified." confirm={{ title: "Reject this request?", confirmLabel: "Reject", danger: true }}>
        Reject
      </ActionButton>
      <ActionButton className={btn.darkSm} action={() => decideClassDay(id, true)} success="Approved. Attendance follows the new arrangement.">
        Approve
      </ActionButton>
    </span>
  );
}
