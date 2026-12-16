"use client";

import { emailSchema } from "@dd/shared/auth";
import {
  ADDRESS_MAX,
  ageOn,
  boardLabel,
  effectiveSessionType,
  FLAT_SUBJECT_LIMIT,
  genderLabel,
  hasSubjectChoice,
  monthlyFor,
  selectedCourseIds,
  type SubjectPicks,
  isGender,
  formatINR,
  GRADES,
  gradeLabel,
  gradeNumber,
  initials,
  isGrade,
  learningModeLabel,
  mobileIssue,
  personNameSchema,
  sessionTypeLabel,
  type Board,
  type Grade,
  type LearningMode,
  type SessionType,
  ALL_SUBJECTS,
} from "@dd/shared/domain";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { Dialog, Field, Segmented, SelectBox, useAction, useToast } from "@/components/ui/client";
import { btn, Card, cx, inputCls, Pill, textareaCls } from "@/components/ui/kit";
import { SubjectPicker } from "@/components/courses/SubjectPicker";
import { approveRegistration, rejectRegistration, requestRegistrationInfo, uploadFile } from "@/lib/actions";
import { parentOutcomeMessage } from "@dd/shared/parent";
import type { CourseLite } from "@/lib/portal";

export type Registration = {
  id: string;
  code: string;
  type: "STUDENT" | "STAFF";
  status: "PENDING" | "INFO_REQUESTED" | "APPROVED" | "REJECTED";
  submittedAt: string;
  decisionNote: string | null;
  photoFileId: string | null;
  data: Record<string, unknown>;
  issues: Record<string, string>;
  duplicate: { match: boolean; label: string | null };
  summary: Record<string, unknown>;
  prevId: string | null;
  nextId: string | null;
};

const str = (v: unknown) => (typeof v === "string" ? v : "");
const ago = (iso: string) => {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return d <= 0 ? "today" : d === 1 ? "1 day ago" : `${d} days ago`;
};
const nameErr = (v: string) => {
  const r = personNameSchema.safeParse(v);
  return r.success ? undefined : r.error.issues[0]?.message;
};

/** Subject picks from the saved registration: { courseId: [subject, …] }. Anything else is ignored. */
function picksFrom(v: unknown): SubjectPicks {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  return Object.fromEntries(
    Object.entries(v as Record<string, unknown>)
      .filter((entry): entry is [string, unknown[]] => Array.isArray(entry[1]))
      .map(([id, list]) => [id, list.filter((s): s is string => typeof s === "string")]),
  );
}

export function RegistrationReview({ r, courses }: { r: Registration; courses: CourseLite[] }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, run] = useAction();
  const decided = r.status === "APPROVED" || r.status === "REJECTED";
  const student = r.type === "STUDENT";

  const [f, setF] = useState(() => ({
    studentName: str(r.data.studentName),
    name: str(r.data.name),
    grade: (isGrade(r.data.grade) ? r.data.grade : "") as Grade | "",
    fatherName: str(r.data.fatherName),
    motherName: str(r.data.motherName),
    mobile: str(r.data.mobile),
    email: str(r.data.email),
    address: str(r.data.address),
    subject: str(r.data.subject),
    courseIds: Array.isArray(r.data.courseIds) ? (r.data.courseIds as string[]) : [],
    subjectsByCourse: picksFrom(r.data.subjectsByCourse),
    board: (r.data.board === "CBSE" || r.data.board === "STATE_BOARD" || r.data.board === "NIOS" || r.data.board === "IGCSE" || r.data.board === "IB" ? r.data.board : "") as Board | "",
    learningMode: (r.data.learningMode === "ONE_ON_ONE" ? "ONE_ON_ONE" : "GROUP") as LearningMode,
    sessionType: (r.data.sessionType === "ONLINE" ? "ONLINE" : "OFFLINE") as SessionType,
  }));
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [photo, setPhoto] = useState<{ id: string; size: number } | null>(null);
  const [dialog, setDialog] = useState<"info" | "reject" | null>(null);
  const [note, setNote] = useState(r.decisionNote ?? "");
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => {
    setF((x) => ({ ...x, [k]: v }));
    setServerErrors((e) => ({ ...e, [k]: "" }));
  };

  // The courses for this grade, board and session type, as the website offers them.
  const gradeCourses = useMemo(
    () =>
      f.grade
        ? courses.filter((c) => c.grades.includes(f.grade as Grade) && c.learningMode === f.learningMode && (!f.board || c.boards.length === 0 || c.boards.includes(f.board)))
        : [],
    [courses, f.grade, f.board, f.learningMode],
  );
  const mandatory = gradeCourses.filter((c) => c.isMandatory && f.grade && [9, 10].includes(gradeNumber(f.grade as Grade)));
  const mandatoryIds = mandatory.map((c) => c.id);
  // Courses with a subject list (picked subject by subject) and the courses taken whole (Olympiad, 1-to-1).
  const subjectCourseIds = new Set(
    gradeCourses.filter((c) => hasSubjectChoice({ pricing: c.pricing, subjects: f.grade ? (c.gradeSubjects[f.grade as Grade] ?? []) : [] })).map((c) => c.id),
  );
  // The subjects picked per course, checked against the grade's list. A mandatory course with no picks takes its whole list.
  const picks: SubjectPicks = Object.fromEntries(
    gradeCourses
      .filter((c) => subjectCourseIds.has(c.id))
      .map((c) => {
        const list = c.gradeSubjects[f.grade as Grade] ?? [];
        const chosen = (f.subjectsByCourse[c.id] ?? []).filter((s) => list.includes(s));
        return [c.id, chosen.length === 0 && mandatoryIds.includes(c.id) ? list : chosen] as const;
      }),
  );
  const plainIds = [...new Set([...f.courseIds.filter((id) => gradeCourses.some((c) => c.id === id && !subjectCourseIds.has(c.id))), ...mandatoryIds.filter((id) => !subjectCourseIds.has(id))])];
  const selectedList = selectedCourseIds(plainIds, picks);
  const selected = new Set(selectedList);
  const monthly = monthlyFor(gradeCourses, selectedList, picks);
  const session = effectiveSessionType(f.learningMode, f.sessionType);

  // Live validation (same rules as the backend, from @dd/shared).
  const errors: Record<string, string | undefined> = student
    ? {
        studentName: nameErr(f.studentName),
        grade: f.grade ? undefined : "Choose a grade.",
        board: f.board ? undefined : "Choose the board.",
        fatherName: nameErr(f.fatherName),
        motherName: nameErr(f.motherName),
        mobile: mobileIssue(f.mobile) ?? undefined,
        email: emailSchema.safeParse(f.email).success ? undefined : "Enter a valid email address.",
        address: !f.address.trim() ? "Enter the residential address." : f.address.length > ADDRESS_MAX ? `Max ${ADDRESS_MAX} characters.` : undefined,
        courseIds: selected.size ? undefined : "Choose at least one course.",
      }
    : {
        name: nameErr(f.name),
        mobile: mobileIssue(f.mobile) ?? undefined,
        email: emailSchema.safeParse(f.email).success ? undefined : "Enter a valid email address.",
        address: f.address.length > ADDRESS_MAX ? `Max ${ADDRESS_MAX} characters.` : undefined,
      };
  const err = (k: string) => serverErrors[k] || errors[k];
  const issueCount = Object.values(errors).filter(Boolean).length;

  const payload = () =>
    student
      ? {
          studentName: f.studentName.trim(),
          grade: f.grade,
          fatherName: f.fatherName.trim(),
          motherName: f.motherName.trim(),
          mobile: f.mobile.trim(),
          email: f.email.trim(),
          address: f.address.trim(),
          board: f.board || undefined,
          courseIds: selectedList,
          subjectsByCourse: Object.fromEntries(selectedList.filter((id) => (picks[id] ?? []).length > 0).map((id) => [id, picks[id]!])),
          learningMode: f.learningMode,
          sessionType: session,
        }
      : { name: f.name.trim(), mobile: f.mobile.trim(), email: f.email.trim(), address: f.address.trim(), subject: f.subject.trim() };

  const afterDecision = () => router.push(r.nextId ? `/admin/approvals/registrations/${r.nextId}` : `/admin/approvals?tab=${student ? "students" : "staff"}`);

  const approve = () =>
    run(() => approveRegistration(r.id, payload(), photo?.id), {
      success: (d) => (student ? [`${f.studentName} is now active.`, d.parentAccount ? parentOutcomeMessage[d.parentAccount] : ""].join(" ").trim() : `${f.name} was approved. Login details were emailed.`),
      onOk: afterDecision,
      onError: (e) => setServerErrors(e.fields ?? {}),
    });

  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) return toast("error", "Photo must be 2 MB or smaller.");
    const fd = new FormData();
    fd.set("file", file);
    fd.set("purpose", "STUDENT_PHOTO");
    const res = await uploadFile(fd);
    if (res.ok) setPhoto({ id: res.data.id, size: res.data.size });
    else toast("error", res.error.message);
  };
  const photoId = photo?.id ?? r.photoFileId;
  const display = student ? f.studentName : f.name;

  const text = (k: keyof typeof f, label: string, opts: { hint?: string; required?: boolean; type?: string; inputMode?: "numeric" | "email" } = {}) => (
    <Field label={label} required={opts.required ?? true} error={err(k)} hint={opts.hint}>
      {(id) => (
        <input
          id={id}
          type={opts.type ?? "text"}
          inputMode={opts.inputMode}
          value={f[k] as string}
          disabled={decided}
          aria-invalid={!!err(k) || undefined}
          onChange={(e) => set(k, e.target.value as never)}
          className={inputCls}
        />
      )}
    </Field>
  );

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
      <div className="grid content-start gap-3">
        <Card
          title={student ? "Student" : "Staff member"}
          action={
            <span className={cx("text-[12.5px] underline underline-offset-2", decided ? "text-muted" : "text-sun-deep")}>
              {r.status === "APPROVED" ? "Approved" : r.status === "REJECTED" ? "Rejected" : r.status === "INFO_REQUESTED" ? "More info requested" : "Pending"} · submitted {ago(r.submittedAt)}
            </span>
          }
        >
          <div className="mb-4 flex flex-wrap items-center gap-4">
            {photoId ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/files/${photoId}`} alt="" className="size-[72px] rounded-2xl object-cover" />
            ) : (
              <span className="grid size-[72px] place-items-center rounded-2xl bg-sage text-[24px] font-semibold">{initials(display || "?")}</span>
            )}
            {student && (
              <div>
                <button type="button" disabled={decided} onClick={() => fileRef.current?.click()} className={btn.white}>
                  {photoId ? "Replace photo" : "Add photo"}
                </button>
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => void onPhoto(e.target.files?.[0])} />
                <p className="mt-1.5 text-[12px] text-muted">JPG/PNG · max 2 MB{photo ? ` · ${(photo.size / 1024 / 1024).toFixed(1)} MB uploaded` : ""}</p>
              </div>
            )}
          </div>
          {student ? (
            <div className="grid gap-4 sm:grid-cols-3">
              {text("studentName", "Student name", { hint: "Letters, . and spaces · max 100" })}
              <Field label="Grade" required error={err("grade")}>
                {(id) => (
                  <SelectBox
                    id={id}
                    value={f.grade}
                    disabled={decided}
                    invalid={!!err("grade")}
                    placeholder=""
                    onChange={(v) => setF((x) => ({ ...x, grade: v as Grade, courseIds: [], subjectsByCourse: {} }))}
                    options={GRADES.map((g) => ({ value: g, label: gradeLabel(g) }))}
                  />
                )}
              </Field>
              {text("fatherName", "Father's name")}
              {text("motherName", "Mother's name")}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {text("name", "Full name", { hint: "Letters, . and spaces · max 100" })}
              <Field label="Subject" error={err("subject")}>
                {(id) => (
                  <SelectBox
                    id={id}
                    value={f.subject}
                    disabled={decided}
                    placeholder="No subject"
                    onChange={(v) => set("subject", v)}
                    options={ALL_SUBJECTS.map((x) => ({ value: x, label: x }))}
                  />
                )}
              </Field>
            </div>
          )}
        </Card>

        {student && (
          <Card title="Student details">
            {(() => {
              const dob = str(r.data.dateOfBirth);
              const age = dob ? ageOn(dob) : null;
              const cardId = str(r.data.schoolIdCardFileId);
              return (
                <>
                  <dl className="divide-y divide-line text-[13.5px]">
                    <Row k="Date of birth" v={dob ? `${dob}${age !== null ? ` · ${age} years` : ""}` : "Not given"} />
                    <Row k="Gender" v={isGender(r.data.gender) ? genderLabel[r.data.gender] : "Not given"} />
                    <Row k="School" v={str(r.data.schoolName) || "Not given"} />
                  </dl>
                  <div className="mt-4">
                    {cardId ? (
                      <a href={`/api/files/${cardId}`} target="_blank" rel="noreferrer" className={btn.white}>
                        View school ID card
                      </a>
                    ) : (
                      <p className="text-[13px] text-muted">No school ID card was sent with this registration.</p>
                    )}
                  </div>
                </>
              );
            })()}
          </Card>
        )}

        <Card title="Contact">
          <div className="grid gap-4 sm:grid-cols-2">
            {text("mobile", "Primary mobile", { inputMode: "numeric" })}
            {text("email", "Email", { type: "email", inputMode: "email", hint: "Login details are sent here" })}
            <Field label="Residential address" required={student} error={err("address")} hint={`Max ${ADDRESS_MAX} characters`} className="sm:col-span-2">
              {(id) => (
                <textarea
                  id={id}
                  rows={3}
                  value={f.address}
                  disabled={decided}
                  maxLength={ADDRESS_MAX + 20}
                  aria-invalid={!!err("address") || undefined}
                  onChange={(e) => set("address", e.target.value)}
                  className={textareaCls}
                />
              )}
            </Field>
          </div>
        </Card>

        {student && (
          <Card title={`Courses for ${f.grade ? gradeLabel(f.grade as Grade) : "…"}`} action={mandatory.length ? <span className="text-[12px] text-muted">{mandatory[0]!.name} is mandatory and on by default</span> : null}>
            {!f.grade || !f.board ? (
              <p className="text-[13.5px] text-muted">{!f.grade ? "Choose a grade first." : "Choose the board to see the courses."}</p>
            ) : (
              <SubjectPicker
                courses={gradeCourses}
                grade={f.grade}
                plainIds={plainIds}
                picks={picks}
                mandatoryIds={mandatoryIds}
                disabled={decided}
                onPlain={(id) => set("courseIds", plainIds.includes(id) ? f.courseIds.filter((x) => x !== id) : [...f.courseIds, id])}
                onSubject={(courseId, subject) => {
                  const current = picks[courseId] ?? [];
                  const flat = gradeCourses.find((c) => c.id === courseId)?.pricing === "FLAT";
                  const next = current.includes(subject) ? current.filter((s) => s !== subject) : flat && current.length >= FLAT_SUBJECT_LIMIT ? current : [...current, subject];
                  set("subjectsByCourse", { ...f.subjectsByCourse, [courseId]: next });
                }}
              />
            )}
            {err("courseIds") && <p className="mt-2 text-[12px] text-danger">{err("courseIds")}</p>}
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Board" required error={err("board")}>
                {(id) => (
                  <SelectBox
                    id={id}
                    value={f.board}
                    disabled={decided}
                    invalid={!!err("board")}
                    placeholder="Select the board"
                    onChange={(v) => setF((x) => ({ ...x, board: v as Board | "", courseIds: [], subjectsByCourse: {} }))}
                    options={[
                      { value: "CBSE", label: boardLabel.CBSE },
                      { value: "STATE_BOARD", label: boardLabel.STATE_BOARD },
                    ]}
                  />
                )}
              </Field>
              <Field label="Learning mode" required>
                {(id) => (
                  <SelectBox
                    id={id}
                    value={f.learningMode}
                    disabled={decided}
                    onChange={(v) => setF((x) => ({ ...x, learningMode: v as LearningMode, courseIds: [], subjectsByCourse: {}, sessionType: v === "ONE_ON_ONE" ? "ONLINE" : x.sessionType }))}
                    options={[
                      { value: "GROUP", label: "Group" },
                      { value: "ONE_ON_ONE", label: "One-on-one" },
                    ]}
                  />
                )}
              </Field>
              <div className="sm:col-span-2">
                <p className="mb-1.5 text-[12.5px] text-ink-soft">Session type</p>
                <Segmented
                  label="Session type"
                  disabled={decided || f.learningMode === "ONE_ON_ONE"}
                  value={session}
                  onChange={(v) => set("sessionType", v)}
                  options={[{ value: "OFFLINE", label: "Offline" }, { value: "ONLINE", label: "Online" }]}
                />
                {f.learningMode === "ONE_ON_ONE" && <p className="mt-1.5 text-[12px] text-muted">One-on-one is always online.</p>}
              </div>
            </div>
          </Card>
        )}
      </div>

      <div className="grid content-start gap-3 lg:sticky lg:top-4">
        <Card title="Summary">
          <dl className="divide-y divide-line text-[13.5px]">
            {student ? (
              <>
                <Row k="Board" v={f.board ? boardLabel[f.board] : "Not given"} />
                <Row k="Monthly fee" v={formatINR(monthly)} />
                <Row k="Courses" v={String(selected.size)} />
                <Row k="Mode" v={`${learningModeLabel(f.learningMode)} · ${sessionTypeLabel(session)}`} />
              </>
            ) : (
              <>
                <Row k="Role" v="Teacher" />
                <Row k="Subject" v={f.subject || "—"} />
              </>
            )}
            <Row k="Duplicate check" v={r.duplicate.match ? <Pill tone="red">{r.duplicate.label}</Pill> : <Pill tone="green">No match</Pill>} />
            <Row k="Validation" v={issueCount ? <Pill tone="red">{issueCount} issue{issueCount > 1 ? "s" : ""}</Pill> : <Pill tone="green">All good</Pill>} />
          </dl>
        </Card>
        <section className="rounded-[18px] bg-ink p-5 text-white">
          <h2 className="text-[15.5px]">Decision</h2>
          <p className="mt-1 text-[12.5px] text-white/75">{decided ? `This registration was ${r.status === "APPROVED" ? "approved" : "rejected"}.` : "Edits are saved with the approval and logged in the audit trail."}</p>
          {r.decisionNote && <p className="mt-2 rounded-xl bg-white/10 p-3 text-[12.5px] text-white/85">{r.decisionNote}</p>}
          {!decided && (
            <div className="mt-4 grid gap-2.5">
              <button type="button" className={cx(btn.sun, "w-full")} disabled={pending || issueCount > 0} onClick={() => void approve()} title={issueCount ? "Fix the highlighted fields first" : undefined}>
                {pending && <span className="spinner" />}
                Approve &amp; send login
              </button>
              <button type="button" className={cx(btn.white, "w-full")} disabled={pending} onClick={() => setDialog("info")}>
                Request more info
              </button>
              <button type="button" className={cx(btn.danger, "w-full")} disabled={pending} onClick={() => setDialog("reject")}>
                Reject
              </button>
              {issueCount > 0 && <p className="text-[12px] text-sun">Fix the {issueCount} highlighted field{issueCount > 1 ? "s" : ""} to approve.</p>}
            </div>
          )}
        </section>
      </div>

      <Dialog open={!!dialog} onClose={() => setDialog(null)} title={dialog === "info" ? "Request more information" : "Reject registration"}>
        <p className="mb-3 text-[13.5px] text-ink-soft">{dialog === "info" ? "The parent gets this message by email." : "Optional: tell them why. They're notified by email."}</p>
        <textarea rows={4} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className={textareaCls} placeholder={dialog === "info" ? "e.g. Please share the correct 10-digit mobile number." : "Reason (optional)"} />
        <p className="mt-1 text-right text-[12px] text-muted">{note.length} / 500</p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={btn.white} onClick={() => setDialog(null)}>
            Cancel
          </button>
          <button
            type="button"
            className={dialog === "reject" ? btn.danger : btn.dark}
            disabled={pending || (dialog === "info" && !note.trim())}
            onClick={() =>
              void run(() => (dialog === "info" ? requestRegistrationInfo(r.id, note.trim()) : rejectRegistration(r.id, note.trim())), {
                success: dialog === "info" ? "Request sent to the parent." : "Registration rejected.",
                onOk: () => (setDialog(null), afterDecision()),
              })
            }
          >
            {pending && <span className="spinner" />}
            {dialog === "info" ? "Send request" : "Reject"}
          </button>
        </div>
      </Dialog>
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
      <dt className="text-ink-soft">{k}</dt>
      <dd className="text-right text-ink">{v}</dd>
    </div>
  );
}
