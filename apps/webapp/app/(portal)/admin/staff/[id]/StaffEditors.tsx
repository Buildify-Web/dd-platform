"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { GradeCourseEditor, type EditorSelection } from "@/components/teaching/GradeCourseEditor";
import { ActionButton, useAction } from "@/components/ui/client";
import { btn, Card } from "@/components/ui/kit";
import { deleteStaff, resetStaffPassword, saveAssignment, setStaffStatus } from "@/lib/actions";
import type { CourseLite } from "@/lib/portal";

/** Reset password / Disable (or Enable) / Delete account. */
export function AccountActions({ id, status, name }: { id: string; status: string; name: string }) {
  const router = useRouter();
  const disabled = status === "DISABLED";
  return (
    <>
      {!disabled && (
        <ActionButton
          className={btn.white}
          action={() => resetStaffPassword(id)}
          success={status === "ACTIVE" ? "Password reset link sent." : "New login details sent."}
          confirm={{ title: "Reset password?", body: status === "ACTIVE" ? `${name} gets an email with a link to set a new password.` : `${name} hasn't activated yet. They'll get a fresh temporary password.`, confirmLabel: "Send email" }}
        >
          Reset password
        </ActionButton>
      )}
      <ActionButton
        className={disabled ? btn.dark : btn.danger}
        action={() => setStaffStatus(id, disabled ? "ACTIVE" : "DISABLED")}
        success={disabled ? "Account enabled." : "Account disabled. They were signed out everywhere."}
        confirm={
          disabled
            ? { title: "Enable this account?", confirmLabel: "Enable" }
            : { title: `Disable ${name}'s account?`, body: "They are signed out on every device and can't sign in until you enable the account again.", confirmLabel: "Disable", danger: true }
        }
      >
        {disabled ? "Enable account" : "Disable account"}
      </ActionButton>
      <ActionButton
        className={btn.danger}
        action={() => deleteStaff(id)}
        success="Staff account deleted."
        onDone={() => router.push("/admin/staff")}
        confirm={{
          title: `Delete ${name}'s account?`,
          body: "This permanently removes the login, assignments, timetable, RFID cards and leave requests. Class updates, homework, tests and attendance they recorded stay in the records. This can't be undone. To keep the account but block sign-in, use Disable instead.",
          confirmLabel: "Delete permanently",
          danger: true,
        }}
      >
        Delete account
      </ActionButton>
    </>
  );
}

/** Teaching assignment, grade by grade: which courses (and subjects) this teacher takes in each grade. */
export function AssignmentEditor({
  staffId,
  initial,
  courses,
  roster,
}: {
  staffId: string;
  initial: { selection: EditorSelection[] };
  courses: CourseLite[];
  /** The students this teacher teaches, each with the subjects they take from them. */
  roster: { grade: string; subjects: string[] }[];
}) {
  const [value, setValue] = useState<EditorSelection[]>(initial.selection);
  const [pending, run] = useAction();
  const catalog = useMemo(() => courses.map((c) => ({ id: c.id, name: c.name, grades: c.grades, gradeSubjects: c.gradeSubjects })), [courses]);
  // Subjects the teacher already teaches students in, per grade (the roster is per student).
  const rosterSubjects = useMemo(() => {
    const out: Record<string, string[]> = {};
    for (const r of roster) for (const s of r.subjects) out[r.grade] = [...new Set([...(out[r.grade] ?? []), s])];
    return out;
  }, [roster]);

  const norm = (s: EditorSelection[]) =>
    JSON.stringify(
      [...s]
        .map((x) => ({ ...x, subjects: [...x.subjects].sort() }))
        .sort((a, b) => `${a.grade}|${a.courseId}`.localeCompare(`${b.grade}|${b.courseId}`)),
    );
  const dirty = norm(value) !== norm(initial.selection);

  return (
    <Card title="Teaching assignment" action={<span className="text-[12px] text-muted">The teacher sees students of these grades and courses</span>}>
      <GradeCourseEditor courses={catalog} value={value} onChange={setValue} rosterSubjects={rosterSubjects} disabled={pending} />
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="text-[12.5px] text-muted">Saving updates the teacher&rsquo;s courses straight away.</p>
        <div className="flex gap-2">
          <button type="button" className={btn.white} disabled={!dirty || pending} onClick={() => setValue(initial.selection)}>
            Discard
          </button>
          <button type="button" className={btn.dark} disabled={!dirty || pending} onClick={() => void run(() => saveAssignment(staffId, { selection: value }), { success: "Assignment saved." })}>
            {pending && <span className="spinner" />}
            Save assignment
          </button>
        </div>
      </div>
    </Card>
  );
}

