"use client";

import { formatINR, istDate, type FeeStatus, type PaymentMethod } from "@dd/shared/domain";
import { useState } from "react";
import { ActionButton, Dialog, Field, SelectBox, Toggle, useAction } from "@/components/ui/client";
import { btn, Card, cx, Empty, inputCls } from "@/components/ui/kit";
import { addEnrolment, addOneTimeCharge, overrideFee, recordPayment, removeCharge, removeEnrolment, saveEnrolmentHours, setFeeReminders, setFeeStatus } from "@/lib/actions";

const digits = (v: string) => v.replace(/\D/g, "");

/** A course the student is on, as the fee record shows it. `standard` is this month's charge without changes. */
export type EnrolledCourse = { id: string; courseId: string; name: string; detail: string | null; pricing: string; units: number; hours: number | null; fee: number; standard: number; override: number | null };
/** A course the admin can add for the student's grade. */
export type AddableCourse = { id: string; label: string; pricing: string; fee: number };

const feeNote = (pricing: string, fee: number) => (pricing === "PER_SUBJECT" ? `${formatINR(fee)} per subject` : pricing === "PER_HOUR" ? `${formatINR(fee)} per hour` : `${formatINR(fee)} a month`);

/** Right card: record an offline payment. Status updates automatically; the parent is notified. */
export function RecordPayment({ studentId, month, balance }: { studentId: string; month: string; balance: number }) {
  const [f, setF] = useState({ amount: "", method: "GPAY" as PaymentMethod, paidOn: istDate(), reference: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, run] = useAction();
  const methods: [PaymentMethod, string][] = [
    ["CASH", "Cash at office"],
    ["GPAY", "GPay"],
    ["BANK_TRANSFER", "Bank transfer"],
  ];
  return (
    <Card title="Record payment">
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => recordPayment(studentId, { month, amount: Number(f.amount), method: f.method, paidOn: f.paidOn, reference: f.reference.trim() }), {
            success: (d) => (d.balance ? `Payment saved. Balance now ${formatINR(d.balance)}.` : "Payment saved. Fees fully paid."),
            onOk: () => setF({ ...f, amount: "", reference: "" }),
            onError: (x) => setErrors(x.fields ?? {}),
          });
        }}
      >
        <Field label="Amount received (₹)" error={errors.amount} hint={balance ? `Balance ${formatINR(balance)}` : undefined}>
          {(id) => <input id={id} inputMode="numeric" value={f.amount} onChange={(e) => setF({ ...f, amount: digits(e.target.value) })} className={inputCls} />}
        </Field>
        <div>
          <p className="mb-1.5 text-[12.5px] text-ink-soft">Method</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Method">
            {methods.map(([m, l]) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={f.method === m}
                onClick={() => setF({ ...f, method: m })}
                className={cx("h-10 rounded-full border px-4 text-[13.5px] transition-colors", f.method === m ? "border-ink bg-ink text-white" : "border-line-2 bg-white hover:border-ink/30")}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date" error={errors.paidOn}>
            {(id) => <input id={id} type="date" max={istDate()} value={f.paidOn} onChange={(e) => setF({ ...f, paidOn: e.target.value })} className={inputCls} />}
          </Field>
          <Field label="Reference" error={errors.reference}>
            {(id) => <input id={id} maxLength={60} placeholder={f.method === "CASH" ? "Optional" : "UTR / IMPS"} value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} className={inputCls} />}
          </Field>
        </div>
        <button type="submit" className={cx(btn.dark, "w-full")} disabled={pending || !Number(f.amount)}>
          {pending && <span className="spinner" />}
          Save payment
        </button>
        <p className="-mt-1 text-[12px] text-muted">Status updates automatically. Parent is notified.</p>
      </form>
    </Card>
  );
}

export function RemindersToggle({ studentId, enabled }: { studentId: string; enabled: boolean }) {
  const [pending, run] = useAction();
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[14.5px]">Automatic reminders</p>
          <p className="text-[12px] text-muted">{enabled ? "10th · 20th · last day while unpaid" : "Exempt: no automatic reminders"}</p>
        </div>
        <Toggle checked={enabled} disabled={pending} label="Automatic reminders" onChange={(v) => void run(() => setFeeReminders(studentId, v), { success: v ? "Reminders on." : "Exempted from reminders." })} />
      </div>
    </Card>
  );
}

export function ManualStatus({ recordId, status, override }: { recordId: string; status: FeeStatus; override: FeeStatus | null }) {
  const [pending, run] = useAction();
  const opts: [Exclude<FeeStatus, "NOT_ALLOCATED">, string][] = [
    ["PAID", "Paid completely"],
    ["PARTIAL", "Paid partially"],
    ["UNPAID", "Unpaid"],
  ];
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[14.5px]">Manual status</p>
        <div role="radiogroup" aria-label="Manual status" className={cx("inline-flex max-w-full overflow-x-auto rounded-full bg-soft p-1", pending && "opacity-60")}>
          {opts.map(([s, l]) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={status === s}
              disabled={pending}
              onClick={() => status !== s && void run(() => setFeeStatus(recordId, s), { success: `Status set to ${l}.` })}
              className={cx("h-8 shrink-0 rounded-full px-3.5 text-[12.5px] transition-colors", status === s ? "bg-white text-ink shadow-[0_1px_3px_rgba(23,38,15,.12)]" : "text-muted hover:text-ink")}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-2 text-[12px] text-muted">For Paid partially, remaining balance is recorded and used in reminders.</p>
      {override && (
        <button type="button" className="mt-2 text-[12.5px] text-brand hover:underline" disabled={pending} onClick={() => void run(() => setFeeStatus(recordId, null), { success: "Status is automatic again." })}>
          Go back to automatic status
        </button>
      )}
    </Card>
  );
}

export function RemoveCharge({ id, label }: { id: string; label: string }) {
  return (
    <ActionButton className="text-[11.5px] text-muted opacity-0 group-hover:opacity-100 hover:text-danger-ink focus-visible:opacity-100" action={() => removeCharge(id)} success="Charge removed." confirm={{ title: `Remove "${label}"?`, confirmLabel: "Remove", danger: true }}>
      Remove
    </ActionButton>
  );
}

/**
 * The student's courses: add one (for their grade), remove one, or change its fee. A change to the fee
 * is the standard charge's replacement for this student (e.g. a sibling concession); "Reset" puts the standard back.
 */
export function CourseLines({ studentId, month, enrolments, addable, currentMonth }: { studentId: string; month: string; enrolments: EnrolledCourse[]; addable: AddableCourse[]; currentMonth: boolean }) {
  const [adding, setAdding] = useState(false);
  const [changing, setChanging] = useState<EnrolledCourse | null>(null);
  return (
    <Card title="Courses" action={<button type="button" className={btn.whiteSm} disabled={!addable.length} onClick={() => setAdding(true)}>+ Add course</button>} pad={false}>
      {enrolments.length === 0 ? (
        <div className="px-4 pb-4 sm:px-5">
          <Empty title="No courses yet">Add the course this student takes. The fee for this month is set from it.</Empty>
        </div>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {enrolments.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
              <div className="min-w-0">
                <p className="text-[14px] font-medium">{e.name}</p>
                {e.detail && <p className="text-[12.5px] text-muted">{e.detail}</p>}
                {e.pricing === "PER_HOUR" && e.override === null && <HoursLine key={`${month}-${e.id}-${e.hours ?? "none"}`} studentId={studentId} month={month} enrolment={e} />}
                {e.override !== null && <p className="text-[12px] text-brand">Fee changed for this student (standard {formatINR(e.standard)})</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-1 text-[14px] font-semibold tabular-nums">{formatINR(e.override ?? e.standard)}</span>
                <button type="button" className={btn.whiteSm} onClick={() => setChanging(e)}>
                  Change fee
                </button>
                <ActionButton
                  className={btn.whiteSm}
                  action={() => removeEnrolment(studentId, e.id)}
                  success="Course removed."
                  confirm={{ title: `Remove ${e.name}?`, body: currentMonth ? "This month's charge is removed. Earlier months stay as they were billed." : "Changes apply from the current month.", confirmLabel: "Remove", danger: true }}
                >
                  Remove
                </ActionButton>
              </div>
            </li>
          ))}
        </ul>
      )}
      {!currentMonth && <p className="border-t border-line px-4 py-3 text-[12px] text-muted sm:px-5">Course changes apply to the current month, not to {month}.</p>}
      <AddCourseDialog open={adding} onClose={() => setAdding(false)} studentId={studentId} addable={addable} />
      {changing && <ChangeFeeDialog key={changing.id} course={changing} studentId={studentId} month={month} onClose={() => setChanging(null)} />}
    </Card>
  );
}

function AddCourseDialog({ open, onClose, studentId, addable }: { open: boolean; onClose: () => void; studentId: string; addable: AddableCourse[] }) {
  const [courseId, setCourseId] = useState("");
  const [pending, run] = useAction();
  const chosen = addable.find((c) => c.id === courseId);
  return (
    <Dialog open={open} onClose={onClose} title="Add a course">
      <div className="grid gap-4">
        <p className="text-[13px] text-muted">Only courses for this student&apos;s grade that they aren&apos;t already on. Their CBSE or State board course is one choice per grade.</p>
        <Field label="Course">
          {(id) => <SelectBox id={id} value={courseId} placeholder="Choose a course…" onChange={setCourseId} options={addable.map((c) => ({ value: c.id, label: `${c.label} · ${feeNote(c.pricing, c.fee)}` }))} />}
        </Field>
        {chosen && <p className="text-[12.5px] text-muted">{chosen.pricing === "PER_HOUR" ? "Hours are added on the student's subjects. Nothing is billed until hours are entered." : "The fee is set from the subjects the student takes."}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={btn.white} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={btn.dark}
            disabled={pending || !courseId}
            onClick={() => void run(() => addEnrolment(studentId, courseId), { success: "Course added.", onOk: () => (setCourseId(""), onClose()) })}
          >
            {pending && <span className="spinner" />}
            Add course
          </button>
        </div>
      </div>
    </Dialog>
  );
}

function ChangeFeeDialog({ course, studentId, month, onClose }: { course: EnrolledCourse; studentId: string; month: string; onClose: () => void }) {
  const [o, setO] = useState({ amount: String(course.override ?? course.standard), reason: "", ongoing: true });
  const [pending, run] = useAction();
  const save = (amount: number, reason: string) =>
    run(() => overrideFee(studentId, { month, courseId: course.courseId, amount, reason, ongoing: o.ongoing }), { success: amount === course.standard ? "Standard fee restored." : "Fee saved.", onOk: onClose });
  return (
    <Dialog open onClose={onClose} title={`Change fee · ${course.name}`}>
      <div className="grid gap-4">
        <p className="text-[13px] text-muted">
          Standard for this month: <span className="text-ink">{formatINR(course.standard)}</span>
          {course.pricing === "PER_SUBJECT" && course.units ? ` (${course.units} ${course.units === 1 ? "subject" : "subjects"})` : ""}
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Monthly fee (₹)" hint={`Standard ${formatINR(course.standard)}`}>
            {(id) => <input id={id} inputMode="numeric" value={o.amount} onChange={(e) => setO({ ...o, amount: digits(e.target.value) })} className={inputCls} />}
          </Field>
          <Field label="Reason">
            {(id) => <input id={id} maxLength={120} placeholder="e.g. sibling concession" value={o.reason} onChange={(e) => setO({ ...o, reason: e.target.value })} className={inputCls} />}
          </Field>
        </div>
        <label className="flex items-center justify-between gap-3 rounded-2xl bg-frame p-3.5 text-[13.5px]">
          <span>
            Keep for future months
            <span className="block text-[12px] text-muted">Off = this month only</span>
          </span>
          <Toggle checked={o.ongoing} label="Keep for future months" onChange={(v) => setO({ ...o, ongoing: v })} />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" className="text-[12.5px] text-brand hover:underline disabled:opacity-50" disabled={pending || course.override === null} onClick={() => void save(course.standard, "")}>
            Reset to standard fee
          </button>
          <div className="flex gap-2">
            <button type="button" className={btn.white} onClick={onClose}>
              Cancel
            </button>
            <button type="button" className={btn.dark} disabled={pending || !Number(o.amount)} onClick={() => void save(Number(o.amount), o.reason.trim())}>
              {pending && <span className="spinner" />}
              Save fee
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

/** "+ One-time payment" (charges card header). */
export function OneTimeButton({ studentId, month }: { studentId: string; month: string }) {
  const [open, setOpen] = useState(false);
  const [t, setT] = useState({ label: "", detail: "", amount: "" });
  const [pending, run] = useAction();
  return (
    <span className="flex flex-wrap gap-2">
      <button type="button" className={btn.whiteSm} onClick={() => setOpen(true)}>
        + One-time payment
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="One-time payment">
        <div className="grid gap-4">
          <p className="text-[13px] text-muted">Counts toward the outstanding balance and reminders for this month.</p>
          <Field label="Item">
            {(id) => <input id={id} maxLength={120} placeholder="e.g. Science Olympiad · Level 1" value={t.label} onChange={(e) => setT({ ...t, label: e.target.value })} className={inputCls} />}
          </Field>
          <Field label="Details (optional)">
            {(id) => <input id={id} maxLength={200} placeholder="e.g. Registration ₹250 + transport ₹300" value={t.detail} onChange={(e) => setT({ ...t, detail: e.target.value })} className={inputCls} />}
          </Field>
          <Field label="Amount (₹)">
            {(id) => <input id={id} inputMode="numeric" value={t.amount} onChange={(e) => setT({ ...t, amount: digits(e.target.value) })} className={inputCls} />}
          </Field>
          <div className="flex justify-end gap-2">
            <button type="button" className={btn.white} onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className={btn.dark}
              disabled={pending || !t.label.trim() || !Number(t.amount)}
              onClick={() => void run(() => addOneTimeCharge(studentId, { month, label: t.label.trim(), detail: t.detail.trim(), amount: Number(t.amount) }), { success: "Charge added. The parent was notified.", onOk: () => (setOpen(false), setT({ label: "", detail: "", amount: "" })) })}
            >
              {pending && <span className="spinner" />}
              Add charge
            </button>
          </div>
        </div>
      </Dialog>
    </span>
  );
}

/** One-to-one (per hour) course on the fee record: enter, edit or delete the hours attended this month; the fee follows. */
function HoursLine({ studentId, month, enrolment }: { studentId: string; month: string; enrolment: EnrolledCourse }) {
  const saved = enrolment.hours;
  const [editing, setEditing] = useState(saved === null);
  const [hours, setHours] = useState(saved === null ? "" : String(saved));
  const [pending, run] = useAction();
  const n = hours === "" ? 0 : Number(hours);
  const save = (value: number | null, success: string) =>
    void run(() => saveEnrolmentHours(studentId, enrolment.id, value, month), { success, onOk: () => setEditing(false) });

  if (!editing && saved !== null) {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="text-[12.5px] text-ink">
          {saved} {saved === 1 ? "hour" : "hours"} × {formatINR(enrolment.fee)} = {formatINR(enrolment.fee * saved)} · billed next month
        </span>
        <button type="button" className={btn.whiteSm} onClick={() => setEditing(true)}>
          Edit hours
        </button>
        <ActionButton
          className={btn.whiteSm}
          action={() => saveEnrolmentHours(studentId, enrolment.id, null, month)}
          success="Hours removed. The fee follows the subjects' hours again."
          confirm={{ title: "Delete these hours?", body: "The hours for this month are removed. The fee goes back to the hours on the student's subjects.", confirmLabel: "Delete", danger: true }}
        >
          Delete hours
        </ActionButton>
      </div>
    );
  }

  return (
    <div className="mt-2 grid gap-1.5">
      <label className="text-[12px] text-muted" htmlFor={`hours-${enrolment.id}`}>
        Enter how many hours the student attended
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={`hours-${enrolment.id}`}
          type="number"
          min={0}
          max={744}
          inputMode="numeric"
          value={hours}
          onChange={(e) => setHours(e.target.value)}
          className={cx(inputCls, "h-9 w-24 px-3 text-[13.5px]")}
        />
        <span className="text-[12.5px] text-ink">
          {hours === "" ? `${formatINR(enrolment.fee)} an hour` : `${n} × ${formatINR(enrolment.fee)} = ${formatINR(enrolment.fee * n)} · billed next month`}
        </span>
        <button type="button" className={btn.whiteSm} disabled={pending || hours === ""} onClick={() => save(Number(hours), "Hours saved. This month's fee was updated.")}>
          {pending && <span className="spinner" />}
          Save hours
        </button>
        {saved !== null && (
          <button type="button" className={btn.whiteSm} onClick={() => { setHours(String(saved)); setEditing(false); }}>
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
