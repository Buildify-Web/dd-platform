"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAction } from "@/components/ui/client";
import { btn, cx, inputCls } from "@/components/ui/kit";
import { setTimetableCover } from "@/lib/actions";

/**
 * Picks who takes one class on one date. The choice is saved only when the admin confirms it.
 * "Usual tutor" removes the cover for that day.
 * When the class was reached from a cancel request (`approve`), confirming approves that request as covered,
 * and the admin returns to the Leave tab.
 */
export function CoverPicker({
  slotId,
  date,
  tutorId,
  options,
  coverStaffId,
  approve = false,
}: {
  slotId: string;
  date: string;
  tutorId: string;
  options: { id: string; name: string }[];
  coverStaffId: string | null;
  approve?: boolean;
}) {
  const saved = coverStaffId ?? "";
  const [pick, setPick] = useState(saved);
  const [pending, run] = useAction();
  const router = useRouter();
  const changed = pick !== saved;
  const name = options.find((o) => o.id === pick)?.name ?? "";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="Who takes this class on this day"
        disabled={pending}
        value={pick}
        onChange={(e) => setPick(e.target.value)}
        className={cx(inputCls, "sm:w-56")}
      >
        <option value="">Usual tutor</option>
        {options
          .filter((o) => o.id !== tutorId)
          .map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
      </select>
      {changed && (
        <>
          <button type="button" className={btn.white} disabled={pending} onClick={() => setPick(saved)}>
            Cancel
          </button>
          <button
            type="button"
            className={btn.dark}
            disabled={pending || (approve && !pick)}
            onClick={() =>
              void run(() => setTimetableCover(slotId, date, pick), {
                success: approve && pick ? `Approved. ${name} takes the class on ${date}.` : pick ? "Cover confirmed for this day." : "Back to the usual tutor for this day.",
                onOk: () => {
                  if (approve) router.push("/admin/approvals?tab=leave");
                },
              })
            }
          >
            {pending && <span className="spinner" />}
            {approve ? "Approve with this tutor" : "Confirm"}
          </button>
        </>
      )}
    </div>
  );
}
