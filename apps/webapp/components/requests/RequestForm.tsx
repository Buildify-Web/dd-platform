"use client";

import { useState } from "react";
import { Field, useAction } from "@/components/ui/client";
import { btn, Card, cx, inputCls, textareaCls } from "@/components/ui/kit";
import { createClassDayRequest, requestLeave } from "@/lib/actions";

type Kind = "LEAVE" | "POSTPONE" | "PREPONE" | "CANCEL";

const KINDS: { key: Kind; label: string; hint: string }[] = [
  { key: "PREPONE", label: "Prepone class", hint: "Move one of your classes to an earlier date and time. Once approved, take the class and its attendance on the new date." },
  { key: "POSTPONE", label: "Postpone class", hint: "Move one of your classes to a later date and time. Once approved, take the class and its attendance on the new date." },
  { key: "CANCEL", label: "Cancel class", hint: "Cancel one of your classes for a day. Once approved, it is a holiday and attendance for that class is blocked." },
];

/** Staff ask for leave, or postpone, prepone or cancel one class. Admin approves or rejects. */
export function RequestForm({ slots, today }: { slots: { id: string; label: string }[]; today: string }) {
  // Nothing is chosen by default: the staff member picks prepone, postpone or cancel first.
  const [kind, setKind] = useState<Kind | null>(null);
  const empty = { slotId: slots[0]?.id ?? "", date: today, newDate: today, newStart: "", newEnd: "", reason: "" };
  const [f, setF] = useState(empty);
  const [pending, run] = useAction();
  const isClass = kind !== null && kind !== "LEAVE";
  const moves = kind === "POSTPONE" || kind === "PREPONE";

  return (
    <Card title="New request">
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {KINDS.map((k) => (
          <button
            key={k.key}
            type="button"
            aria-pressed={kind === k.key}
            onClick={() => setKind(k.key)}
            className={cx("rounded-xl border px-3 py-2.5 text-left text-[13.5px]", kind === k.key ? "border-ink bg-ink text-white" : "border-line bg-white hover:border-ink")}
          >
            {k.label}
          </button>
        ))}
      </div>
      <p className="mb-4 text-[12.5px] text-muted">{kind ? KINDS.find((k) => k.key === kind)?.hint : "Choose what you want to request."}</p>

      {kind === null ? null : isClass && slots.length === 0 ? (
        <p className="text-[13.5px] text-muted">You have no classes on the timetable yet, so there is nothing to move or cancel.</p>
      ) : (
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (kind === null) return;
            const reason = f.reason.trim();
            if (kind === "LEAVE") {
              void run(() => requestLeave({ fromDate: f.date, toDate: f.date, reason }), { success: "Leave requested. Admin will review it.", onOk: () => setF(empty) });
            } else {
              void run(
                () =>
                  createClassDayRequest({
                    kind,
                    slotId: f.slotId,
                    date: f.date,
                    ...(moves ? { newDate: f.newDate, newStart: f.newStart, newEnd: f.newEnd } : {}),
                    reason,
                  }),
                { success: "Request sent. Admin will review it.", onOk: () => setF(empty) },
              );
            }
          }}
        >
          {isClass && (
            <Field label="Class" required>
              {(id) => (
                <select id={id} required value={f.slotId} onChange={(e) => setF({ ...f, slotId: e.target.value })} className={inputCls}>
                  {slots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          <Field label={isClass ? "Date of the class" : "Date"} required hint={isClass ? "The day the class is on the timetable." : undefined}>
            {(id) => <input id={id} type="date" required min={today} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className={cx(inputCls, "sm:w-52")} />}
          </Field>
          {moves && (
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="New date" required>
                {(id) => <input id={id} type="date" required min={today} value={f.newDate} onChange={(e) => setF({ ...f, newDate: e.target.value })} className={inputCls} />}
              </Field>
              <Field label="New start time" required>
                {(id) => <input id={id} type="time" required value={f.newStart} onChange={(e) => setF({ ...f, newStart: e.target.value })} className={inputCls} />}
              </Field>
              <Field label="New end time" required>
                {(id) => <input id={id} type="time" required value={f.newEnd} onChange={(e) => setF({ ...f, newEnd: e.target.value })} className={inputCls} />}
              </Field>
            </div>
          )}
          <Field label="Reason" required hint={`${f.reason.length} / 500`}>
            {(id) => <textarea id={id} rows={3} required maxLength={500} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} className={textareaCls} />}
          </Field>
          <div className="flex justify-end">
            <button type="submit" className={btn.dark} disabled={pending || !f.reason.trim() || (isClass && !f.slotId)}>
              {pending && <span className="spinner" />}
              Send request
            </button>
          </div>
        </form>
      )}
    </Card>
  );
}
