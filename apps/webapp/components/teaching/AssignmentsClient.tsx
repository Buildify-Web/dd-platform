"use client";

import { useMemo, useState } from "react";
import { GRADES, gradeLabel, type Grade } from "@dd/shared/domain";
import { ITrash } from "@/components/portal/icons";
import { ActionButton, CopyButton, useAction, useToast } from "@/components/ui/client";
import { btn, Card, cx, inputCls, labelCls } from "@/components/ui/kit";
import { ChoiceBox, Step } from "@/components/ui/steps";
import { createAssignment, deleteAssignment, fileLink } from "@/lib/actions";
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
      <div className="grid gap-6">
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
        <div className="grid gap-3">
        {cls && (
          <p className="rounded-xl bg-cream px-3.5 py-2.5 text-[13.5px]">
            Sharing with <strong className="font-semibold">{cls.label}</strong>
          </p>
        )}
        <UploadField purpose="ASSIGNMENT" accept=".pdf,.doc,.docx,image/*" maxMb={10} hint="PDF, Word or photo" value={file} onChange={setFile} />
        <div className="grid gap-1.5">
        <label className={labelCls} htmlFor="asg-title">
          Title
        </label>
        <input id="asg-title" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
        </div>
        <button
          type="button"
          className={cx(btn.dark, "w-full")}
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
        <p className="text-[12.5px] text-muted">Students and parents get a link right away.</p>
        </div>
      </Step>
      </div>
    </Card>
  );
}

export function AssignmentRowActions({ id, fileId, title, admin }: { id: string; fileId: string; title: string; admin: boolean }) {
  const toast = useToast();
  return (
    <span className="flex items-center gap-2">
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
