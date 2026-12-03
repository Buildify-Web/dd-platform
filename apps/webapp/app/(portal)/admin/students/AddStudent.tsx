"use client";

import { emailSchema } from "@dd/shared/auth";
import {
  ADDRESS_MAX,
  BOARDS,
  type Board,
  boardLabel,
  effectiveSessionType,
  GRADES,
  type Grade,
  gradeLabel,
  hasSubjectChoice,
  LEARNING_MODES,
  type LearningMode,
  learningModeLabel,
  mobileIssue,
  monthlyFor,
  personNameSchema,
  selectedCourseIds,
  SESSION_TYPES,
  type SessionType,
  sessionTypeLabel,
  FLAT_SUBJECT_LIMIT,
  type SubjectPicks,
} from "@dd/shared/domain";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SubjectPicker } from "@/components/courses/SubjectPicker";
import { IPlus } from "@/components/portal/icons";
import { Dialog, Field, SelectBox, useAction } from "@/components/ui/client";
import { btn, inputCls, textareaCls } from "@/components/ui/kit";
import { addStudent } from "@/lib/actions";
import type { CourseLite } from "@/lib/portal";

/**
 * "Add student": an admin adds a student directly. Only courses offered for the chosen grade, board
 * and learning mode are offered, and the admin picks the subjects in each course. Teachers and hours
 * are added afterwards on the student's Subjects tab.
 */
export function AddStudentButton({ courses }: { courses: CourseLite[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({
    name: "",
    grade: "" as "" | Grade,
    board: "CBSE" as Board,
    learningMode: "GROUP" as LearningMode,
    sessionType: "OFFLINE" as SessionType,
    fatherName: "",
    motherName: "",
    mobile: "",
    email: "",
    address: "",
    courseIds: [] as string[],
    subjectsByCourse: {} as SubjectPicks,
  });
  const [touched, setTouched] = useState(false);
  const [server, setServer] = useState<Record<string, string>>({});
  const [pending, run] = useAction();

  const oneToOne = f.learningMode === "ONE_ON_ONE";
  const eligible = courses.filter(
    (c) => (!f.grade || c.grades.includes(f.grade)) && c.learningMode === f.learningMode && (c.boards.length === 0 || c.boards.includes(f.board)),
  );
  // Courses with a subject list are picked subject by subject; the rest are taken whole.
  const subjectCourseIds = new Set(eligible.filter((c) => f.grade && hasSubjectChoice({ pricing: c.pricing, subjects: c.gradeSubjects[f.grade] ?? [] })).map((c) => c.id));
  const plainIds = f.courseIds.filter((id) => eligible.some((c) => c.id === id) && !subjectCourseIds.has(id));
  const picks: SubjectPicks = Object.fromEntries(
    eligible
      .filter((c) => subjectCourseIds.has(c.id))
      .map((c) => {
        const list = f.grade ? (c.gradeSubjects[f.grade] ?? []) : [];
        return [c.id, (f.subjectsByCourse[c.id] ?? []).filter((s) => list.includes(s))] as const;
      }),
  );
  const selectedList = selectedCourseIds(plainIds, picks);
  const monthly = monthlyFor(eligible, selectedList, picks);

  const errors: Record<string, string | undefined> = {
    name: personNameSchema.safeParse(f.name).success ? undefined : "Letters, . and spaces only.",
    grade: f.grade ? undefined : "Choose a grade.",
    fatherName: f.fatherName && !personNameSchema.safeParse(f.fatherName).success ? "Letters, . and spaces only." : undefined,
    motherName: f.motherName && !personNameSchema.safeParse(f.motherName).success ? "Letters, . and spaces only." : undefined,
    mobile: mobileIssue(f.mobile) ?? undefined,
    email: f.email && !emailSchema.safeParse(f.email).success ? "Enter a valid email address." : undefined,
    address: f.address.length > ADDRESS_MAX ? `Max ${ADDRESS_MAX} characters.` : undefined,
  };
  const err = (k: string) => server[k] || (touched ? errors[k] : undefined);
  const invalid = Object.values(errors).some(Boolean);

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => {
    setF((x) => ({ ...x, [k]: v }));
    setServer({});
  };
  // A new grade, board or learning mode changes which courses are offered, so the picks start again.
  const changeChoice = <K extends "grade" | "board" | "learningMode">(k: K, v: (typeof f)[K]) => {
    setF((x) => ({ ...x, [k]: v, courseIds: [], subjectsByCourse: {} }));
    setServer({});
  };
  const togglePlain = (id: string) => set("courseIds", plainIds.includes(id) ? plainIds.filter((x) => x !== id) : [...plainIds, id]);
  const toggleSubject = (courseId: string, subject: string) => {
    const current = picks[courseId] ?? [];
    const flat = eligible.find((c) => c.id === courseId)?.pricing === "FLAT";
    const next = current.includes(subject) ? current.filter((s) => s !== subject) : flat && current.length >= FLAT_SUBJECT_LIMIT ? current : [...current, subject];
    set("subjectsByCourse", { ...f.subjectsByCourse, [courseId]: next });
  };
  const reset = () => {
    setF({ name: "", grade: "", board: "CBSE", learningMode: "GROUP", sessionType: "OFFLINE", fatherName: "", motherName: "", mobile: "", email: "", address: "", courseIds: [], subjectsByCourse: {} });
    setTouched(false);
    setServer({});
  };

  return (
    <>
      <button type="button" className={btn.dark} onClick={() => setOpen(true)}>
        <IPlus className="size-4 text-sun" />
        Add student
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Add a student" wide>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            setTouched(true);
            if (invalid || !f.grade || selectedList.length === 0) return;
            void run(
              () =>
                addStudent({
                  name: f.name.trim(),
                  grade: f.grade,
                  board: f.board,
                  learningMode: f.learningMode,
                  sessionType: effectiveSessionType(f.learningMode, f.sessionType),
                  fatherName: f.fatherName.trim(),
                  motherName: f.motherName.trim(),
                  mobile: f.mobile.trim(),
                  email: f.email.trim(),
                  address: f.address.trim(),
                  courseIds: selectedList,
                  subjectsByCourse: Object.fromEntries(selectedList.filter((id) => (picks[id] ?? []).length > 0).map((id) => [id, picks[id]!])),
                }),
              {
                success: "Student added. Add their teachers and hours on the Subjects tab.",
                onOk: (d) => {
                  setOpen(false);
                  reset();
                  router.push(`/admin/students/${d.id}`);
                },
                onError: (x) => setServer(x.fields ?? {}),
              },
            );
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <Field label="Student name" required error={err("name")}>
              {(id) => <input id={id} value={f.name} maxLength={100} aria-invalid={!!err("name") || undefined} onChange={(e) => set("name", e.target.value)} className={inputCls} />}
            </Field>
            <Field label="Grade" required error={err("grade")}>
              {(id) => (
                <SelectBox
                  id={id}
                  value={f.grade}
                  placeholder="Choose a grade"
                  onChange={(v) => changeChoice("grade", v as Grade)}
                  options={GRADES.map((g) => ({ value: g, label: gradeLabel(g) }))}
                />
              )}
            </Field>
            <Field label="Board" required>
              {(id) => <SelectBox id={id} value={f.board} onChange={(v) => changeChoice("board", v as Board)} options={BOARDS.map((b) => ({ value: b, label: boardLabel[b] }))} />}
            </Field>
            <Field label="Learning mode">
              {(id) => (
                <SelectBox id={id} value={f.learningMode} onChange={(v) => changeChoice("learningMode", v as LearningMode)} options={LEARNING_MODES.map((m) => ({ value: m, label: learningModeLabel(m) }))} />
              )}
            </Field>
            <Field label="Session type" hint={oneToOne ? "One-on-one is always online." : undefined}>
              {(id) => (
                <SelectBox
                  id={id}
                  value={oneToOne ? "ONLINE" : f.sessionType}
                  disabled={oneToOne}
                  onChange={(v) => set("sessionType", v as SessionType)}
                  options={SESSION_TYPES.map((s) => ({ value: s, label: sessionTypeLabel(s) }))}
                />
              )}
            </Field>
            <Field label="Mobile" required error={err("mobile")}>
              {(id) => <input id={id} inputMode="numeric" value={f.mobile} aria-invalid={!!err("mobile") || undefined} onChange={(e) => set("mobile", e.target.value)} className={inputCls} />}
            </Field>
            <Field label="Father's name" error={err("fatherName")}>
              {(id) => <input id={id} value={f.fatherName} onChange={(e) => set("fatherName", e.target.value)} className={inputCls} />}
            </Field>
            <Field label="Mother's name" error={err("motherName")}>
              {(id) => <input id={id} value={f.motherName} onChange={(e) => set("motherName", e.target.value)} className={inputCls} />}
            </Field>
            <Field label="Email (optional)" error={err("email")}>
              {(id) => <input id={id} type="email" value={f.email} onChange={(e) => set("email", e.target.value)} className={inputCls} />}
            </Field>
            <Field label="Address" error={err("address")} className="sm:col-span-2 xl:col-span-3">
              {(id) => <textarea id={id} rows={2} value={f.address} onChange={(e) => set("address", e.target.value)} className={textareaCls} />}
            </Field>
          </div>

          <div>
            <p className="mb-2 text-[12.5px] text-ink-soft">
              Courses and subjects
              <span className="ml-2 text-muted">{f.grade ? "Offered for this grade, board and learning mode" : "Choose a grade to see the courses"}</span>
            </p>
            {f.grade && (
              <SubjectPicker
                courses={eligible}
                grade={f.grade}
                plainIds={plainIds}
                picks={picks}
                onPlain={togglePlain}
                onSubject={toggleSubject}
              />
            )}
            {f.grade && !eligible.length && <p className="text-[13px] text-muted">No course is offered for this grade, board and learning mode yet.</p>}
            {err("courseIds") && <p className="mt-1.5 text-[12px] text-danger">{err("courseIds")}</p>}
            {err("subjectsByCourse") && <p className="mt-1.5 text-[12px] text-danger">{err("subjectsByCourse")}</p>}
            {selectedList.length > 0 && (
              <p className="mt-2 text-[12.5px] text-muted">
                Monthly total ₹{Math.round(monthly).toLocaleString("en-IN")}
                {oneToOne ? " · hourly courses start at 0 hours. Enter the hours on the student's Subjects tab." : ""}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" className={btn.white} onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="submit" className={btn.dark} disabled={pending}>
              {pending && <span className="spinner" />}
              Add student
            </button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
