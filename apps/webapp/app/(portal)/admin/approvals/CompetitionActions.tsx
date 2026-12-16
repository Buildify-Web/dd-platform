"use client";

import { useState, type FormEvent } from "react";
import { ActionButton, Dialog, useAction } from "@/components/ui/client";
import { btn, textareaCls } from "@/components/ui/kit";
import { decideCompetitionSignup } from "@/lib/actions";

/** Approve adds the sign-up's total to that month's fee. Decline sends the admin's note to the parent. */
export function CompetitionActions({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState("");
  const [pending, run] = useAction();

  const decline = (e: FormEvent) => {
    e.preventDefault();
    const text = note.trim();
    if (!text) return setNoteError("Tell the parent why.");
    setNoteError("");
    void run(() => decideCompetitionSignup(id, false, text), {
      success: "Sign-up declined. The parent has been told.",
      onOk: () => {
        setOpen(false);
        setNote("");
      },
    });
  };

  return (
    <span className="inline-flex gap-2">
      <button type="button" className={btn.dangerSm} disabled={pending} onClick={() => setOpen(true)}>
        Decline
      </button>
      <ActionButton
        className={btn.darkSm}
        action={() => decideCompetitionSignup(id, true, "")}
        success="Approved. The fee is added to the month's fee."
        confirm={{ title: "Approve this sign-up?", body: "The total is added to this child's fee for the competition's month.", confirmLabel: "Approve" }}
      >
        Approve
      </ActionButton>
      <Dialog open={open} onClose={() => setOpen(false)} title="Decline this sign-up?">
        <form onSubmit={decline} noValidate className="grid gap-4">
          <div>
            <label htmlFor={`note-${id}`} className="mb-1.5 block text-[12.5px] text-ink-soft">
              Note for the parent
            </label>
            <textarea id={`note-${id}`} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} aria-invalid={!!noteError || undefined} className={textareaCls} />
            {noteError && <p className="mt-1.5 text-[12px] text-danger">{noteError}</p>}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className={btn.white} onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="submit" className={btn.danger} disabled={pending}>
              {pending && <span className="spinner" />}
              Decline sign-up
            </button>
          </div>
        </form>
      </Dialog>
    </span>
  );
}
