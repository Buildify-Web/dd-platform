"use client";

import { useState } from "react";
import { saveWebsiteCourse } from "@/lib/actions";
import { btn, cx, inputCls } from "@/components/ui/kit";
import { Dialog, Field, useAction } from "@/components/ui/client";

/**
 * Edit button for one fee line on the website's Courses screen. Saves the fee and subjects for the
 * website only, so the course in Academics is not changed.
 */
export function WebsiteCourseEdit({
  courseId,
  grade,
  label,
  fee,
  subjects,
}: {
  courseId: string;
  grade: string;
  label: string;
  fee: number;
  /** The grade's subjects to edit. Leave out when the line has no subject list. */
  subjects?: string[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={btn.whiteSm} onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && <Editor courseId={courseId} grade={grade} fee={fee} subjects={subjects} onClose={() => setOpen(false)} />}
    </>
  );
}

function Editor({ courseId, grade, fee, subjects, onClose }: { courseId: string; grade: string; fee: number; subjects?: string[]; onClose: () => void }) {
  const [amount, setAmount] = useState(String(fee));
  const [list, setList] = useState((subjects ?? []).join(", "));
  const [pending, run] = useAction();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const parsed = list
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    <Dialog open onClose={onClose} title="Edit on website">
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const monthlyFee = Number(amount);
          const body = subjects !== undefined ? { monthlyFee, grade, subjects: parsed } : { monthlyFee };
          void run(() => saveWebsiteCourse(courseId, body), { success: "Saved to the website.", onOk: onClose, onError: (x) => setErrors(x.fields ?? {}) });
        }}
      >
        <p className="text-[12.5px] text-muted">Changes show on the website only. The course in Academics stays as it is.</p>
        <Field label="Monthly fee (₹)" required error={errors.monthlyFee}>
          {(id) => <input id={id} type="number" min={0} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} className={cx(inputCls)} />}
        </Field>
        {subjects !== undefined && (
          <Field label="Subjects for this grade" hint="Separate subjects with commas" error={errors.subjects}>
            {(id) => <textarea id={id} rows={3} value={list} onChange={(e) => setList(e.target.value)} className="w-full rounded-xl border border-field bg-white px-3.5 py-2.5 text-[14px]" />}
          </Field>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className={btn.white} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={btn.dark} disabled={pending || amount === "" || Number(amount) < 0}>
            {pending && <span className="spinner" />}
            Save to website
          </button>
        </div>
      </form>
    </Dialog>
  );
}
