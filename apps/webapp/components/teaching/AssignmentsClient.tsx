"use client";

import { useMemo, useState } from "react";
import { GRADES, gradeLabel, type Grade } from "@dd/shared/domain";
import { ITrash } from "@/components/portal/icons";
import { ActionButton, CopyButton, Dialog, useAction, useToast } from "@/components/ui/client";
import { btn, Card, cx, inputCls, labelCls } from "@/components/ui/kit";
import { ChoiceBox, Step } from "@/components/ui/steps";
import { createAssignment, deleteAssignment, fileLink, setAssignmentDue } from "@/lib/actions";
import type { ClassOpt } from "@/lib/portal";
import { UploadField, type Uploaded } from "./UploadField";

/**
 * Left card: "New assignment" in three steps, top to bottom: 1 the grade, 2 the subject in that grade,
 * 3 the file, title and share. Each step is a row of boxes; the next step opens once the one above is picked.
 */
export function NewAssignment({ classes }: { classes: ClassOpt[] }) {
  const grades = useMemo(() => GRADES.filter((g) => classes.some((c) => c.grade === g)), [classes]);
  const [grade, setGrade] = useState<Grade | null>(grades[0] ?? null);
  const [key, setKey] = useState<string | null>(null);
  const [file, setFile] = useState<Uploaded | null>(null);
  const [title, setTitle] = useState("");
  const [pending, run] = useAction();

  const subjects = classes.filter((c) => c.grade === grade);
  const cls = classes.find((c) => c.key === key) ?? null;

  if (!classes.length)
    return (
      <Card title="New assignment" className="content-start self-start">
        <p className="text-[13px] text-muted">Assignments are for Grades 9–12. You have no classes in those grades.</p>
      </Card>
    );

  return (
    <Card title="New assignment" className="content-start self-start">
      <Step n={1} title="Choose the grade">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {grades.map((g) => (
            <ChoiceBox
              key={g}
              selected={g === grade}
              onClick={() => {
                setGrade(g);
                setKey(null);
              }}
            >
              {gradeLabel(g)}
            </ChoiceBox>
          ))}
        </div>
      </Step>

      <Step n={2} title="Choose the subject" disabled={!grade}>
        <div className="grid grid-cols-2 gap-2">
          {subjects.map((c) => (
            <ChoiceBox key={c.key} selected={c.key === key} onClick={() => setKey(c.key)} sub={c.studentCount ? `${c.studentCount} ${c.studentCount === 1 ? "student" : "students"}` : undefined}>
              {c.short}
            </ChoiceBox>
          ))}
        </div>
      </Step>

      <Step n={3} title="Add the file and share" disabled={!cls}>
        {cls && (
          <p className="mb-3 rounded-xl bg-cream px-3.5 py-2.5 text-[13.5px]">
            Sharing with <strong className="font-semibold">{cls.label}</strong>
          </p>
        )}
        <UploadField purpose="ASSIGNMENT" accept=".pdf,.doc,.docx,image/*" maxMb={10} hint="PDF, Word or photo" value={file} onChange={setFile} />
        <label className={cx(labelCls, "mt-4")} htmlFor="asg-title">
          Title
        </label>
        <input id="asg-title" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
        <button
          type="button"
          className={cx(btn.dark, "mt-5 w-full")}
          disabled={pending || !cls || !file || !title.trim()}
          onClick={() => {
            if (!cls || !file) return;
            void run(() => createAssignment({ title: title.trim(), grade: cls.grade, courseId: cls.courseId, subject: cls.subject, fileId: file.id }), {
              success: "Shared. Students and parents got a link.",
              onOk: () => (setFile(null), setTitle("")),
            });
          }}
        >
          {pending && <span className="spinner" />}
          Share with class
        </button>
        <p className="mt-3 text-[12.5px] text-muted">Students and parents get a link right away.</p>
      </Step>
    </Card>
  );
}

/** Due date edit (creator or admin). Pick a date from today on, or clear it. */
function DueDateEdit({ id, due, title }: { id: string; due: string | null; title: string }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(due ?? "");
  const [pending, run] = useAction();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  return (
    <>
      <button type="button" className={btn.whiteSm} title={`Change the due date of ${title}`} onClick={() => setOpen(true)}>
        Due date
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Change due date">
        <div className="grid gap-4">
          <p className="text-[13.5px] text-ink-soft">{title}</p>
          <input type="date" aria-label="Due date" min={today} value={value} onChange={(e) => setValue(e.target.value)} className={inputCls} />
          <div className="flex justify-between gap-2">
            <button type="button" className={btn.white} disabled={pending || !due} onClick={() => void run(() => setAssignmentDue(id, null), { success: "Due date removed.", onOk: () => setOpen(false) })}>
              Remove date
            </button>
            <div className="flex gap-2">
              <button type="button" className={btn.white} onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button type="button" className={btn.dark} disabled={pending || !value || value === due} onClick={() => void run(() => setAssignmentDue(id, value), { success: "Due date updated. Parents were told.", onOk: () => setOpen(false) })}>
                {pending && <span className="spinner" />}
                Save
              </button>
            </div>
          </div>
        </div>
      </Dialog>
    </>
  );
}

export function AssignmentRowActions({ id, fileId, title, admin, due }: { id: string; fileId: string; title: string; admin: boolean; due: string | null }) {
  const toast = useToast();
  return (
    <span className="flex items-center gap-2">
      <DueDateEdit id={id} due={due} title={title} />
      <CopyButton
        getText={async () => {
          const r = await fileLink(fileId);
          if (!r.ok) {
            toast("error", r.error.message);
            return null;
          }
          return r.data.url;
        }}
      />
      <ActionButton
        className={btn.iconDanger}
        title={`Delete ${title}`}
        action={() => deleteAssignment(id)}
        success="Deleted. Its link no longer works."
        confirm={{ title: "Delete this assignment?", body: `It's removed for ${admin ? "the teacher, " : ""}students and parents, and the link stops working.`, confirmLabel: "Delete", danger: true }}
      >
        <ITrash className="size-4" />
      </ActionButton>
    </span>
  );
}
