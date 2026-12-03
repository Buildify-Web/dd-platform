"use client";

import { emailSchema } from "@dd/shared/auth";
import { useState } from "react";
import { Field, useAction } from "@/components/ui/client";
import { Avatar, btn, Card, inputCls, Pill } from "@/components/ui/kit";
import { gradeLabel, gradeNumber, type Grade } from "@dd/shared/domain";
import Link from "next/link";
import { giveStaffLogin } from "@/lib/actions";

/** For a teacher from the roster with no sign-in: gives them one (the email is their username). */
export function GiveLoginForm({ staffId, name }: { staffId: string; name: string }) {
  const [email, setEmail] = useState("");
  const [touched, setTouched] = useState(false);
  const [server, setServer] = useState<string | undefined>();
  const [pending, run] = useAction();
  const issue = email && !emailSchema.safeParse(email).success ? "Enter a valid email address." : undefined;
  return (
    <Card title="Login" action={<Pill tone="sun">No login yet</Pill>}>
      <p className="mb-4 text-[13px] text-muted">
        {name.split(" ")[0]} is on the student roster but has no sign-in. Give them one: the email is their username, and they get a temporary password by email.
      </p>
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setTouched(true);
          if (!email || issue) return;
          void run(() => giveStaffLogin(staffId, email.trim()), {
            success: "Login given. Login details were emailed.",
            onError: (x) => setServer(x.fields?.email ?? x.message),
          });
        }}
      >
        <Field label="Email (username)" required error={server ?? (touched ? issue : undefined)}>
          {(id) => <input id={id} type="email" value={email} onChange={(e) => (setEmail(e.target.value), setServer(undefined))} className={inputCls} />}
        </Field>
        <button type="submit" className={btn.dark} disabled={pending || !email || !!issue}>
          {pending && <span className="spinner" />}
          Give login
        </button>
      </form>
    </Card>
  );
}

export type RosterStudent = { id: string; code: string; name: string; grade: string; subjects: string[] };

/**
 * The students this teacher teaches, from the roster. Full width: a strip with how many students each
 * subject has, then one tile per student (name, code, grade and the subjects). Tiles link to that
 * student's Subjects tab.
 */
export function RosterCard({ subjects, students }: { subjects: string[]; students: RosterStudent[] }) {
  const count = (subject: string) => students.filter((s) => s.subjects.includes(subject)).length;
  const ordered = [...students].sort((a, b) => gradeNumber(b.grade as Grade) - gradeNumber(a.grade as Grade) || a.name.localeCompare(b.name));
  return (
    <section className="rounded-[18px] border border-line bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[15.5px] font-normal text-ink">Students they teach</h2>
          <p className="mt-0.5 text-[12.5px] text-muted">Set on each student&apos;s Subjects tab</p>
        </div>
        {students.length > 0 && (
          <p className="text-[13px] text-ink-soft">
            <span className="text-[20px] font-semibold tabular-nums text-ink">{students.length}</span> {students.length === 1 ? "student" : "students"}
          </p>
        )}
      </div>

      {students.length === 0 ? (
        <div className="mt-6 rounded-2xl bg-frame px-5 py-8 text-center text-[13.5px] text-muted">
          No students yet. Add this teacher on a student&apos;s Subjects tab, and their students appear here.
        </div>
      ) : (
        <>
          <ul className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {subjects.map((s) => (
              <li key={s} className="rounded-2xl bg-sage/60 px-3.5 py-3">
                <p className="truncate text-[12.5px] text-ink-soft">{s}</p>
                <p className="mt-1 text-[22px] leading-none font-semibold tabular-nums text-ink">{count(s)}</p>
              </li>
            ))}
          </ul>

          <ul className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {ordered.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/admin/students/${s.id}?tab=subjects`}
                  className="group flex h-full flex-col gap-4 rounded-[16px] border border-line bg-white p-4 transition-colors hover:border-ink/30 hover:bg-frame/50"
                >
                  <div className="flex items-start gap-3">
                    <Avatar name={s.name} size={40} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14.5px] text-ink group-hover:text-brand">{s.name}</p>
                      <p className="text-[12px] text-muted">{s.code}</p>
                    </div>
                    <span className="shrink-0 rounded-full bg-soft px-2.5 py-1 text-[11.5px] whitespace-nowrap text-ink-soft">{gradeLabel(s.grade as Grade)}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {s.subjects.map((x) => (
                      <span key={x} className="rounded-full bg-sage px-2.5 py-1 text-[12px] leading-none text-ink">
                        {x}
                      </span>
                    ))}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
