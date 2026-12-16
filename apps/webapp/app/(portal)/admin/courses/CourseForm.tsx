"use client";

import {
  type Board,
  BOARDS,
  boardLabel,
  COURSE_CATEGORIES,
  COURSE_PRICINGS,
  courseCategoryLabel,
  type CoursePricing,
  GRADES,
  gradeLabel,
  gradesAllowedFor,
  type CourseCategory,
  type Grade,
  LEARNING_MODES,
  type LearningMode,
  learningModeLabel,
  pricingLabel,
  tuitionSubjectsOfGrade,
} from "@dd/shared/domain";
import { useState } from "react";
import { IPlus } from "@/components/portal/icons";
import { ActionButton, Chip, Dialog, Field, SelectBox, Toggle, useAction } from "@/components/ui/client";
import { btn, inputCls } from "@/components/ui/kit";
import { archiveCourse, saveCourse } from "@/lib/actions";

export type CourseRow = {
  id: string;
  name: string;
  category: string;
  grades: string[];
  boards: string[];
  learningMode: string;
  pricing: string;
  subjects: string[];
  gradeSubjects: Record<string, string[]>;
  monthlyFee: number;
  isMandatory: boolean;
  published: boolean;
};

function CourseDialog({ open, onClose, course }: { open: boolean; onClose: () => void; course?: CourseRow }) {
  const [f, setF] = useState(() => ({
    name: course?.name ?? "",
    category: (course?.category ?? "SUBJECT") as CourseCategory,
    grades: new Set<string>(course?.grades ?? []),
    boards: new Set<string>(course?.boards ?? []),
    learningMode: (course?.learningMode ?? "GROUP") as LearningMode,
    pricing: (course?.pricing ?? "FLAT") as CoursePricing,
    subjectsByGrade: { ...(course?.gradeSubjects ?? {}) } as Record<string, string[]>,
    monthlyFee: String(course?.monthlyFee ?? ""),
    isMandatory: course?.isMandatory ?? false,
    published: course?.published ?? true,
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, run] = useAction();
  const allowed = gradesAllowedFor(f.category);
  const noSubjectList = f.category === "OLYMPIAD" || f.pricing === "PER_HOUR";
  const toggleGrade = (g: string) => {
    const n = new Set(f.grades);
    if (n.has(g)) n.delete(g);
    else n.add(g);
    setF({ ...f, grades: n });
  };
  const toggleBoard = (b: string) => {
    const n = new Set(f.boards);
    if (n.has(b)) n.delete(b);
    else n.add(b);
    setF({ ...f, boards: n });
  };
  return (
    <Dialog open={open} onClose={onClose} title={course ? `Edit ${course.name}` : "New course"} wide>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const body = {
            name: f.name.trim(),
            category: f.category,
            grades: [...f.grades].filter((g) => allowed.includes(g as Grade)),
            boards: BOARDS.filter((b) => f.boards.has(b)),
            learningMode: f.learningMode,
            pricing: f.pricing,
            // Subjects come from the institute's grade list, for the grades the course is offered for.
            // Olympiad and one-to-one courses are billed as a whole, so they take no subject list.
            gradeSubjects: noSubjectList
              ? {}
              : Object.fromEntries(
                  GRADES.filter((g) => f.grades.has(g) && allowed.includes(g))
                    .map((g) => [g, (f.subjectsByGrade[g] ?? []).filter((x) => tuitionSubjectsOfGrade(g).includes(x))] as const)
                    .filter(([, list]) => list.length > 0),
                ),
            monthlyFee: Number(f.monthlyFee),
            isMandatory: f.category === "SUBJECT" && f.isMandatory,
            published: f.published,
          };
          void run(() => saveCourse(course?.id ?? null, body), { success: course ? "Course saved." : "Course created.", onOk: onClose, onError: (x) => setErrors(x.fields ?? {}) });
        }}
      >
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Field label="Course name" required error={errors.name} hint="Max 100 characters">
            {(id) => <input id={id} required maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inputCls} />}
          </Field>
          <Field label="Type" required>
            {(id) => (
              <SelectBox id={id} value={f.category} onChange={(v) => setF({ ...f, category: v as CourseCategory })} options={COURSE_CATEGORIES.map((c) => ({ value: c, label: courseCategoryLabel[c] }))} />
            )}
          </Field>
        </div>
        <div>
          <p className="mb-2 text-[12.5px] text-ink-soft">
            Eligible grades <span className="text-danger">*</span>
            <span className="ml-2 text-muted">{f.category === "PHONICS" ? "Phonics: Pre-KG – Grade 2 only" : f.category === "SUBJECT" ? "Subjects: Grade 9 – 12" : f.category === "OTHER" ? "" : "Pre-KG – Grade 8"}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            {GRADES.map((g) => (
              <Chip key={g} selected={f.grades.has(g) && allowed.includes(g)} disabled={!allowed.includes(g)} onClick={() => toggleGrade(g)}>
                {gradeLabel(g)}
              </Chip>
            ))}
          </div>
          {errors.grades && <p className="mt-1.5 text-[12px] text-danger">{errors.grades}</p>}
        </div>
        <div>
          <p className="mb-2 text-[12.5px] text-ink-soft">
            Boards
            <span className="ml-2 text-muted">None selected = offered for any board</span>
          </p>
          <div className="flex flex-wrap gap-2">
            {BOARDS.map((b: Board) => (
              <Chip key={b} selected={f.boards.has(b)} onClick={() => toggleBoard(b)}>
                {boardLabel[b]}
              </Chip>
            ))}
          </div>
          {errors.boards && <p className="mt-1.5 text-[12px] text-danger">{errors.boards}</p>}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Learning mode">
            {(id) => (
              <SelectBox id={id} value={f.learningMode} onChange={(v) => setF({ ...f, learningMode: v as LearningMode })} options={LEARNING_MODES.map((m) => ({ value: m, label: learningModeLabel(m) }))} />
            )}
          </Field>
          <Field label="How the fee is charged" hint="Fee for each subject: the fee is charged once for every subject the student takes">
            {(id) => (
              <SelectBox id={id} value={f.pricing} onChange={(v) => setF({ ...f, pricing: v as CoursePricing })} options={COURSE_PRICINGS.map((p) => ({ value: p, label: pricingLabel[p] }))} />
            )}
          </Field>
        </div>
        <Field label={f.pricing === "PER_HOUR" ? "Fee per hour (₹)" : f.pricing === "PER_SUBJECT" ? "Fee for each subject per month (₹)" : "Monthly fee (₹)"} required error={errors.monthlyFee}>
          {(id) => <input id={id} required inputMode="numeric" value={f.monthlyFee} onChange={(e) => setF({ ...f, monthlyFee: e.target.value.replace(/\D/g, "") })} className={inputCls} />}
        </Field>
        {noSubjectList && GRADES.some((g) => f.grades.has(g) && allowed.includes(g)) && (
          <p className="rounded-xl bg-mist px-4 py-3 text-[12.5px] text-ink-soft">
            {f.pricing === "PER_HOUR" ? "One-to-one is billed per hour, per subject, so it has no subject list." : "Olympiad & Spell Bee is billed as a whole course, so it has no subject list."}
          </p>
        )}
        {!noSubjectList && GRADES.some((g) => f.grades.has(g) && allowed.includes(g)) && (
          <div className="grid gap-3">
            <p className="text-[12.5px] text-ink-soft">
              Subjects by grade
              <span className="ml-2 text-muted">Only the subjects the institute offers in each grade. Shown on the website with the fee for each grade.</span>
            </p>
            {GRADES.filter((g) => f.grades.has(g) && allowed.includes(g)).map((g) => {
              const offered = tuitionSubjectsOfGrade(g);
              const chosen = f.subjectsByGrade[g] ?? [];
              return (
                <div key={g} className="rounded-2xl border border-line p-3">
                  <p className="mb-2 text-[13px] text-ink">{gradeLabel(g)}</p>
                  <div className="flex flex-wrap gap-2">
                    {offered.map((sub) => (
                      <Chip
                        key={sub}
                        selected={chosen.includes(sub)}
                        onClick={() =>
                          setF({ ...f, subjectsByGrade: { ...f.subjectsByGrade, [g]: chosen.includes(sub) ? chosen.filter((x) => x !== sub) : [...chosen, sub] } })
                        }
                      >
                        {sub}
                      </Chip>
                    ))}
                  </div>
                </div>
              );
            })}
            {errors.gradeSubjects && <p className="text-[12px] text-danger">{errors.gradeSubjects}</p>}
          </div>
        )}
        <div className="grid gap-3 rounded-2xl bg-frame p-4">
          <label className="flex items-center justify-between gap-3 text-[14px]">
            <span>
              Published
              <span className="block text-[12px] text-muted">Shown to parents in Course Enrolment</span>
            </span>
            <Toggle checked={f.published} label="Published" onChange={(v) => setF({ ...f, published: v })} />
          </label>
          {f.category === "SUBJECT" && (
            <label className="flex items-center justify-between gap-3 text-[14px]">
              <span>
                Mandatory for Grades 9–10
                <span className="block text-[12px] text-muted">Always included and on by default (Maths & Science)</span>
              </span>
              <Toggle checked={f.isMandatory} label="Mandatory" onChange={(v) => setF({ ...f, isMandatory: v })} />
            </label>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className={btn.white} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={btn.dark} disabled={pending || !f.name.trim() || !f.grades.size || f.monthlyFee === ""}>
            {pending && <span className="spinner" />}
            {course ? "Save course" : "Create course"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function CourseDialogButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={btn.dark} onClick={() => setOpen(true)}>
        <IPlus className="size-4 text-sun" />
        New course
      </button>
      {open && <CourseDialog open={open} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Edit only: opens the same course editor. Used on the website content Courses screen. */
export function CourseEditButton({ course, label = "Edit" }: { course: CourseRow; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={btn.whiteSm} onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && <CourseDialog open={open} onClose={() => setOpen(false)} course={course} />}
    </>
  );
}

export function CourseActions({ course, archived, students }: { course: CourseRow; archived: boolean; students: number }) {
  return (
    <span className="inline-flex gap-2">
      <ActionButton
        className={btn.whiteSm}
        disabled={!archived && students > 0}
        title={!archived && students > 0 ? "Students are enrolled" : undefined}
        action={() => archiveCourse(course.id, !archived)}
        success={archived ? "Course restored." : "Course archived."}
        confirm={archived ? undefined : { title: `Archive ${course.name}?`, body: "It's hidden from enrolment. You can restore it later.", confirmLabel: "Archive" }}
      >
        {archived ? "Restore" : "Archive"}
      </ActionButton>
    </span>
  );
}
