"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { FLAT_SUBJECT_LIMIT, hasSubjectChoice, monthlyFor, selectedCourseIds, type SubjectPicks } from "@dd/shared/domain";
import { ArrowUpRight, Check } from "@/components/icons";
import { cx } from "@/components/ui";
import {
  ADDRESS_MAX,
  ageOn,
  BOARD_OPTIONS,
  fieldErrorsOf,
  GENDER_OPTIONS,
  ID_CARD_MAX_BYTES,
  ID_CARD_TYPES,
  LEARNING_OPTIONS,
  NAME_MAX,
  REG_GRADES,
  registrationSchema,
  SCHOOL_MAX,
  SESSION_OPTIONS,
  STUDENT_AGE_MAX,
  STUDENT_AGE_MIN,
} from "@/lib/registration";

type Values = {
  studentName: string;
  grade: string;
  fatherName: string;
  motherName: string;
  mobile: string;
  email: string;
  schoolName: string;
  dateOfBirth: string;
  gender: string;
  address: string;
  board: "" | "CBSE" | "STATE_BOARD";
  learningMode: "" | "GROUP" | "ONE_ON_ONE";
  sessionType: "" | "OFFLINE" | "ONLINE";
};

type Course = {
  id: string;
  name: string;
  monthlyFee: number;
  isMandatory: boolean;
  pricing: "FLAT" | "PER_SUBJECT" | "PER_HOUR";
  subjects: string[];
};

const MANDATORY_GRADES = ["GRADE_9", "GRADE_10"];
const initial: Values = {
  studentName: "",
  grade: "",
  fatherName: "",
  motherName: "",
  mobile: "",
  email: "",
  schoolName: "",
  dateOfBirth: "",
  gender: "",
  address: "",
  board: "",
  learningMode: "",
  sessionType: "",
};

const field =
  "w-full border border-line bg-paper px-5 py-3.5 text-base text-ink placeholder:text-ghost sm:text-sm outline-none transition-colors focus:border-brand focus:bg-white aria-[invalid=true]:border-red-500";
const label = "mb-2 block text-sm text-ink";
const sectionTitle = "text-xs font-medium uppercase tracking-[0.14em] text-muted";

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** The fee shown in a course's heading: per subject for per-subject courses, flat for the rest. */
function courseFee(c: Course) {
  if (c.pricing === "PER_HOUR") return `${inr(c.monthlyFee)}/hour per subject`;
  if (c.pricing === "PER_SUBJECT") return `${inr(c.monthlyFee)} per subject/mo`;
  return `${inr(c.monthlyFee)}/mo`;
}

/** Marks a label as required. Every field on this form is required. */
function RequiredMark() {
  return (
    <span aria-hidden className="ml-0.5 text-red-600">
      *
    </span>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-5">
      <legend className={cx(sectionTitle, "mb-1")}>{title}</legend>
      {children}
    </fieldset>
  );
}

function ErrorText({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1.5 pl-4 text-xs text-red-600">
      {message}
    </p>
  );
}

function Choice({ name, options, value, onChange, disabled, invalid }: { name: string; options: readonly { value: string; label: string }[]; value: string; onChange: (v: string) => void; disabled?: boolean; invalid?: boolean }) {
  return (
    <div role="radiogroup" aria-label={name} aria-invalid={invalid || undefined} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            className={cx(
              "h-11 rounded-full border px-5 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-60",
              on ? "border-ink bg-ink text-white" : "border-line bg-paper text-ink-soft hover:border-ink",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function RegistrationForm() {
  const [v, setV] = useState<Values>(initial);
  // The course list is kept with the grade, board and session type it was loaded for, so a stale list never shows.
  const courseKey = v.grade && v.board && v.learningMode ? `${v.grade}|${v.board}|${v.learningMode}` : "";
  const [loaded, setLoaded] = useState<{ key: string; courses: Course[] } | null>(null);
  const [failedKey, setFailedKey] = useState("");
  const courses = courseKey && loaded?.key === courseKey ? loaded.courses : [];
  const coursesLoading = !!courseKey && loaded?.key !== courseKey && failedKey !== courseKey;
  const coursesError = !!courseKey && failedKey === courseKey;
  // Courses taken as a whole (Olympiad, 1-to-1) are in `picked`. Courses with a subject list are in `subjectPicks`.
  const [picked, setPicked] = useState<string[]>([]);
  const [subjectPicks, setSubjectPicks] = useState<SubjectPicks>({});
  const selectedIds = selectedCourseIds(picked, subjectPicks);
  const [card, setCard] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [code, setCode] = useState("");

  const set = <K extends keyof Values>(k: K, val: Values[K]) => {
    setV((x) => ({ ...x, [k]: val }));
    setErrors((e) => ({ ...e, [k]: "" }));
  };

  // A new grade, board or session type clears the picked courses and subjects; the list reloads for the new choice.
  const changeChoice = <K extends "grade" | "board" | "learningMode">(k: K, val: Values[K]) => {
    set(k, val);
    setPicked([]);
    setSubjectPicks({});
    setErrors((e) => ({ ...e, courseIds: "", subjectsByCourse: "" }));
  };

  // Courses offered for the chosen grade, board and session type. Mandatory courses (Grades 9–10) are always included.
  useEffect(() => {
    if (!courseKey) return;
    const grade = v.grade;
    const query = new URLSearchParams({ grade, board: v.board, learningMode: v.learningMode });
    let cancelled = false;
    fetch(`/api/registration/courses?${query.toString()}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ courses: Course[] }>) : Promise.reject(new Error("courses"))))
      .then((d) => {
        if (cancelled) return;
        setLoaded({ key: courseKey, courses: d.courses });
        setFailedKey("");
        const mandatory = MANDATORY_GRADES.includes(grade) ? d.courses.filter((c) => c.isMandatory) : [];
        setPicked(mandatory.filter((c) => !hasSubjectChoice(c)).map((c) => c.id));
        setSubjectPicks(Object.fromEntries(mandatory.filter((c) => hasSubjectChoice(c)).map((c) => [c.id, [...c.subjects]])));
      })
      .catch(() => {
        if (!cancelled) setFailedKey(courseKey);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the choice changes; the values are read from it
  }, [courseKey]);

  const isLocked = (c: Course) => c.isMandatory && MANDATORY_GRADES.includes(v.grade);

  const toggleCourse = (c: Course) => {
    if (isLocked(c)) return;
    setPicked((p) => (p.includes(c.id) ? p.filter((x) => x !== c.id) : [...p, c.id]));
    setErrors((e) => ({ ...e, courseIds: "" }));
  };

  const toggleSubject = (c: Course, subject: string) => {
    if (isLocked(c)) return;
    setSubjectPicks((p) => {
      const current = p[c.id] ?? [];
      if (current.includes(subject)) return { ...p, [c.id]: current.filter((s) => s !== subject) };
      // A flat "Any 4 subjects" course takes at most four.
      if (c.pricing === "FLAT" && current.length >= FLAT_SUBJECT_LIMIT) return p;
      return { ...p, [c.id]: [...current, subject] };
    });
    setErrors((e) => ({ ...e, courseIds: "", subjectsByCourse: "" }));
  };

  // The picks that go to the server: only the courses that are selected, with at least one subject each.
  const picksToSend = (): SubjectPicks =>
    Object.fromEntries(selectedIds.filter((id) => (subjectPicks[id] ?? []).length > 0).map((id) => [id, subjectPicks[id]!]));

  const monthly = monthlyFor(courses, selectedIds, subjectPicks);
  const hourlyPicked = courses.some((c) => selectedIds.includes(c.id) && c.pricing === "PER_HOUR");
  const subjectCount = Object.values(subjectPicks).reduce((n, list) => n + list.length, 0);
  const age = v.dateOfBirth ? ageOn(v.dateOfBirth) : null;

  function pickFile(file: File | undefined) {
    if (!file) return setCard(null);
    setCard(file);
    setErrors((e) => ({ ...e, schoolIdCardFileId: "" }));
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === "sending") return;

    const subjectsByCourse = picksToSend();
    const parsed = registrationSchema.safeParse({ ...v, courseIds: selectedIds, subjectsByCourse });
    const next: Record<string, string> = parsed.success ? {} : fieldErrorsOf(parsed.error);
    if (!card) next.schoolIdCardFileId = "Upload a photo of the school ID card.";
    else if (card.size > ID_CARD_MAX_BYTES) next.schoolIdCardFileId = "The photo must be 5 MB or smaller.";
    else if (!(ID_CARD_TYPES as readonly string[]).includes(card.type)) next.schoolIdCardFileId = "Upload a JPG, PNG, WebP or PDF.";

    if (Object.keys(next).length) {
      setErrors(next);
      setFormError("Please check the highlighted fields.");
      document.getElementById(Object.keys(next)[0]!)?.focus();
      return;
    }

    setErrors({});
    setFormError("");
    setStatus("sending");
    const fd = new FormData();
    for (const [k, val] of Object.entries(v)) fd.append(k, val);
    for (const id of selectedIds) fd.append("courseIds", id);
    fd.append("subjectsByCourse", JSON.stringify(subjectsByCourse));
    fd.append("schoolIdCard", card!);
    fd.append("company", String(new FormData(e.currentTarget).get("company") ?? ""));

    try {
      const res = await fetch("/api/registration", { method: "POST", body: fd });
      const body = (await res.json().catch(() => ({}))) as { code?: string; error?: string; fieldErrors?: Record<string, string> };
      if (!res.ok) {
        setErrors(body.fieldErrors ?? {});
        setFormError(body.error ?? "Something went wrong. Please try again.");
        setStatus("idle");
        return;
      }
      setCode(body.code ?? "");
      setStatus("sent");
    } catch {
      setFormError("Network error. Please check your connection and try again.");
      setStatus("idle");
    }
  }

  if (status === "sent") {
    return (
      <div role="status" className="flex min-h-[460px] flex-col items-center justify-center text-center">
        <span className="grid size-14 place-items-center rounded-full bg-sun text-ink">
          <Check className="size-7" strokeWidth={2.4} />
        </span>
        <h2 className="mt-6 text-2xl font-medium text-ink">Registration received</h2>
        {code && (
          <p className="mt-3 rounded-full bg-mist px-4 py-1.5 text-sm text-ink-soft">
            Reference <strong className="font-semibold text-ink">{code}</strong>
          </p>
        )}
        <p className="mt-4 max-w-sm text-sm text-ink-soft">
          The school will review the details and your ID card. Once approved, login details are emailed to the parent’s email address.
        </p>
        <button
          type="button"
          onClick={() => {
            setV(initial);
            setPicked([]);
            setSubjectPicks({});
            setCard(null);
            setLoaded(null);
            setFailedKey("");
            setStatus("idle");
            setCode("");
          }}
          className="btn-gloss btn-gloss-light mt-8 rounded-full bg-mist px-6 py-3 text-sm text-ink hover:bg-sun"
        >
          Register another child
        </button>
      </div>
    );
  }

  const errText = (k: string) => <ErrorText id={`${k}-error`} message={errors[k]} />;
  const invalid = (k: string) => !!errors[k] || undefined;

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-9" aria-describedby={formError ? "form-error" : undefined}>
      <div>
        <h2 className="text-2xl font-normal text-ink">Student registration</h2>
        <p className="mt-2 text-xs text-muted">
          Every field is required. <span className="text-red-600">*</span>
        </p>
      </div>

      <Section title="About the student">
        <div className="grid gap-x-3 gap-y-5 sm:grid-cols-2">
          <div>
            <label htmlFor="studentName" className={label}>Student’s full name<RequiredMark /></label>
            <input id="studentName" name="studentName" required aria-required="true" value={v.studentName} maxLength={NAME_MAX} onChange={(e) => set("studentName", e.target.value)} placeholder="As on the school record" className={cx(field, "rounded-full")} aria-invalid={invalid("studentName")} aria-describedby={errors.studentName ? "studentName-error" : undefined} />
            {errText("studentName")}
          </div>
          <div>
            <label htmlFor="grade" className={label}>Grade<RequiredMark /></label>
            <select id="grade" name="grade" required aria-required="true" value={v.grade} onChange={(e) => changeChoice("grade", e.target.value)} aria-invalid={invalid("grade")} className={cx(field, "rounded-full")}>
              <option value="">Select the grade</option>
              {REG_GRADES.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </select>
            {errText("grade")}
          </div>
          <div>
            <label htmlFor="dateOfBirth" className={label}>Date of birth<RequiredMark /></label>
            <input id="dateOfBirth" name="dateOfBirth" type="date" required aria-required="true" value={v.dateOfBirth} max={new Date().toISOString().slice(0, 10)} onChange={(e) => set("dateOfBirth", e.target.value)} className={cx(field, "rounded-full")} aria-invalid={invalid("dateOfBirth")} />
            <p className="mt-1.5 pl-4 text-xs text-muted">{age !== null && age >= 0 ? `Age ${age} years` : `Ages ${STUDENT_AGE_MIN}–${STUDENT_AGE_MAX}`}</p>
            {errText("dateOfBirth")}
          </div>
          <div>
            <span className={label}>Gender<RequiredMark /></span>
            <Choice name="Gender" options={GENDER_OPTIONS} value={v.gender} onChange={(val) => set("gender", val)} invalid={!!errors.gender} />
            {errText("gender")}
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="schoolName" className={label}>School<RequiredMark /></label>
            <input id="schoolName" name="schoolName" required aria-required="true" value={v.schoolName} maxLength={SCHOOL_MAX} onChange={(e) => set("schoolName", e.target.value)} placeholder="Name of the school the student attends" className={cx(field, "rounded-full")} aria-invalid={invalid("schoolName")} />
            {errText("schoolName")}
          </div>
        </div>
      </Section>

      <Section title="Parents">
        <div className="grid gap-x-3 gap-y-5 sm:grid-cols-2">
          <div>
            <label htmlFor="fatherName" className={label}>Father’s name<RequiredMark /></label>
            <input id="fatherName" name="fatherName" required aria-required="true" value={v.fatherName} maxLength={NAME_MAX} onChange={(e) => set("fatherName", e.target.value)} className={cx(field, "rounded-full")} aria-invalid={invalid("fatherName")} />
            {errText("fatherName")}
          </div>
          <div>
            <label htmlFor="motherName" className={label}>Mother’s name<RequiredMark /></label>
            <input id="motherName" name="motherName" required aria-required="true" value={v.motherName} maxLength={NAME_MAX} onChange={(e) => set("motherName", e.target.value)} className={cx(field, "rounded-full")} aria-invalid={invalid("motherName")} />
            {errText("motherName")}
          </div>
          <div>
            <label htmlFor="mobile" className={label}>Parent’s mobile number<RequiredMark /></label>
            <input
              id="mobile"
              name="mobile"
              required
              aria-required="true"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={10}
              value={v.mobile}
              placeholder="10-digit number"
              onChange={(e) => set("mobile", e.target.value.replace(/\D/g, "").slice(0, 10))}
              className={cx(field, "rounded-full")}
              aria-invalid={invalid("mobile")}
            />
            {errText("mobile")}
          </div>
          <div>
            <label htmlFor="email" className={label}>Parent’s email<RequiredMark /></label>
            <input id="email" name="email" required aria-required="true" type="email" inputMode="email" autoComplete="email" value={v.email} onChange={(e) => set("email", e.target.value)} placeholder="Login details are sent here" className={cx(field, "rounded-full")} aria-invalid={invalid("email")} />
            {errText("email")}
          </div>
        </div>
      </Section>

      <Section title="Address">
        <div>
          <label htmlFor="address" className={label}>Residential address<RequiredMark /></label>
          <textarea id="address" name="address" required aria-required="true" rows={3} maxLength={ADDRESS_MAX + 20} value={v.address} onChange={(e) => set("address", e.target.value)} className={cx(field, "rounded-2xl")} aria-invalid={invalid("address")} />
          <p className="mt-1.5 pl-4 text-xs text-muted">Up to {ADDRESS_MAX} characters</p>
          {errText("address")}
        </div>
      </Section>

      <Section title="Courses">
        <div className="grid gap-x-3 gap-y-5 sm:grid-cols-2">
          <div>
            <label htmlFor="board" className={label}>Board<RequiredMark /></label>
            <select id="board" name="board" required aria-required="true" value={v.board} onChange={(e) => changeChoice("board", e.target.value as Values["board"])} aria-invalid={invalid("board")} className={cx(field, "rounded-full")}>
              <option value="">Select the board</option>
              {BOARD_OPTIONS.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
            </select>
            {errText("board")}
          </div>
          <div>
            <label htmlFor="learningMode" className={label}>Learning mode<RequiredMark /></label>
            <select
              id="learningMode"
              name="learningMode"
              required
              aria-required="true"
              value={v.learningMode}
              onChange={(e) => {
                const mode = e.target.value as Values["learningMode"];
                changeChoice("learningMode", mode);
                if (mode === "ONE_ON_ONE") setV((x) => ({ ...x, sessionType: "ONLINE" }));
              }}
              aria-invalid={invalid("learningMode")}
              className={cx(field, "rounded-full")}
            >
              <option value="">Select the learning mode</option>
              {LEARNING_OPTIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
            {errText("learningMode")}
          </div>
        </div>

        <div>
          <p className={label}>
            Courses and subjects<RequiredMark />
          </p>
          {!v.grade || !v.board || !v.learningMode ? (
            <p className="rounded-2xl bg-mist px-5 py-4 text-sm text-ink-soft">Choose the grade, board and learning mode to see the courses.</p>
          ) : coursesError ? (
            <p className="rounded-2xl bg-mist px-5 py-4 text-sm text-red-600">We couldn’t load the courses. Please refresh and try again.</p>
          ) : (
            <details className="group relative">
              <summary
                className={cx(
                  field,
                  "flex cursor-pointer list-none items-center justify-between rounded-full [&::-webkit-details-marker]:hidden",
                  (errors.courseIds || errors.subjectsByCourse) && "border-red-500",
                )}
              >
                <span className={selectedIds.length ? "text-ink" : "text-ghost"}>
                  {coursesLoading ? "Loading courses…" : selectedIds.length ? `${subjectCount + picked.length} selected` : "Choose courses and subjects"}
                </span>
                <span aria-hidden className="text-ink-soft transition-transform group-open:rotate-180">▾</span>
              </summary>
              <div className="mt-2 grid max-h-[420px] gap-2 overflow-y-auto rounded-[1.25rem] border border-line bg-white p-2">
                {courses.length === 0 && !coursesLoading && <p className="px-4 py-3 text-sm text-ink-soft">No courses are open for this grade, board and learning mode yet.</p>}
                {courses.map((c) => {
                  const locked = isLocked(c);

                  if (hasSubjectChoice(c)) {
                    const chosen = subjectPicks[c.id] ?? [];
                    const flat = c.pricing === "FLAT";
                    const full = flat && chosen.length >= FLAT_SUBJECT_LIMIT;
                    return (
                      <div key={c.id} className="rounded-xl border border-line px-4 py-3">
                        <div className="flex items-start justify-between gap-4">
                          <p className="text-sm text-ink">
                            {c.name}
                            {locked && <span className="ml-2 text-[11px] text-muted">required</span>}
                          </p>
                          <p className="shrink-0 whitespace-nowrap text-xs text-ink-soft">{flat ? `${inr(c.monthlyFee)}/mo for any ${FLAT_SUBJECT_LIMIT}` : courseFee(c)}</p>
                        </div>
                        <div className="mt-3 grid gap-1 sm:grid-cols-2">
                          {c.subjects.map((s) => {
                            const on = chosen.includes(s);
                            const disabled = locked || (!on && full);
                            return (
                              <label key={s} className={cx("flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm text-ink hover:bg-mist", disabled && !locked ? "cursor-not-allowed opacity-50" : "cursor-pointer", locked && "cursor-default")}>
                                <span className="flex items-center gap-3">
                                  <input type="checkbox" checked={on} disabled={disabled} onChange={() => toggleSubject(c, s)} className="size-4 accent-ink" />
                                  {s}
                                </span>
                                {!flat && <span className="text-xs text-ink-soft">{inr(c.monthlyFee)}/mo</span>}
                              </label>
                            );
                          })}
                        </div>
                        {flat && (
                          <p className="mt-2 text-xs text-muted">
                            Choose up to {FLAT_SUBJECT_LIMIT} · {chosen.length} chosen
                          </p>
                        )}
                      </div>
                    );
                  }

                  const on = picked.includes(c.id);
                  return (
                    <label key={c.id} className={cx("flex cursor-pointer items-start justify-between gap-4 rounded-xl px-4 py-3 hover:bg-mist", locked && "cursor-default")}>
                      <span className="flex min-w-0 items-start gap-3">
                        <input type="checkbox" checked={on || locked} disabled={locked} onChange={() => toggleCourse(c)} className="mt-0.5 size-4 shrink-0 accent-ink" />
                        <span className="min-w-0">
                          <span className="block text-sm text-ink">
                            {c.name}
                            {locked && <span className="ml-2 text-[11px] text-muted">required</span>}
                          </span>
                          {c.pricing === "PER_HOUR" && <span className="mt-0.5 block text-xs text-ink-soft">Any individual subject</span>}
                        </span>
                      </span>
                      <span className="shrink-0 whitespace-nowrap text-xs text-ink-soft">{courseFee(c)}</span>
                    </label>
                  );
                })}
              </div>
            </details>
          )}
          {selectedIds.length > 0 && (
            <p className="mt-2 pl-4 text-xs text-ink-soft">
              Monthly total {inr(monthly)}
              {hourlyPicked ? " · hourly courses are charged per hour and not included" : ""} · final fees are confirmed by the school
            </p>
          )}
          {errText("courseIds")}
          {errText("subjectsByCourse")}
        </div>
      </Section>

      <Section title="Session type">
        <div>
          <span className={label}>
            Session type<RequiredMark />
          </span>
          <Choice name="Session type" options={SESSION_OPTIONS} value={v.sessionType} onChange={(val) => set("sessionType", val as Values["sessionType"])} disabled={v.learningMode === "ONE_ON_ONE"} invalid={!!errors.sessionType} />
          {errText("sessionType")}
          {v.learningMode === "ONE_ON_ONE" && <p className="mt-1.5 pl-4 text-xs text-muted">One-on-one classes are always online.</p>}
        </div>
      </Section>

      <Section title="School ID card">
        <div>
          <label htmlFor="schoolIdCardFileId" className={cx(field, "flex cursor-pointer flex-col items-start gap-1 rounded-[1.25rem] border-dashed")} aria-invalid={invalid("schoolIdCardFileId")}>
            <span className="text-sm text-ink">
              {card ? card.name : "Choose a photo of the school ID card"}
              {!card && <RequiredMark />}
            </span>
            <span className="text-xs text-muted">{card ? `${(card.size / 1024 / 1024).toFixed(1)} MB` : "JPG, PNG, WebP or PDF · up to 5 MB"}</span>
          </label>
          <input id="schoolIdCardFileId" name="schoolIdCard" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" onChange={(e) => pickFile(e.target.files?.[0])} />
          {errText("schoolIdCardFileId")}
        </div>
      </Section>

      {/* Honeypot: real visitors never see or fill this. */}
      <input type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" />

      {formError && (
        <p id="form-error" role="alert" className="rounded-2xl bg-red-50 px-5 py-3 text-sm text-red-700">
          {formError}
        </p>
      )}

      <div className="flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-relaxed text-muted">Your details are used only for admissions. The school reviews every registration before it is confirmed.</p>
        <button type="submit" disabled={status === "sending"} className="btn-gloss inline-flex items-center justify-center gap-2 rounded-full bg-ink px-8 py-4 text-sm text-white hover:bg-brand disabled:opacity-60">
          {status === "sending" ? "Sending…" : "Submit registration"}
          {status !== "sending" && <ArrowUpRight className="size-4" />}
        </button>
      </div>
    </form>
  );
}
