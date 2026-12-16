"use client";

import { useState } from "react";
import { PhotoDropzone } from "./PhotoDropzone";
import { deleteTutor, saveTutor, uploadWebsitePhoto } from "@/lib/actions";
import { ActionButton, Dialog, Field, Toggle, useAction } from "@/components/ui/client";
import { btn, cx, inputCls, Pill } from "@/components/ui/kit";

export type TutorStep = { kind: "education" | "research" | "work"; title: string; place: string | null; when: string | null; note: string | null };
export type TutorRow = {
  id: string;
  name: string;
  headline: string;
  tags: string[];
  teaches: { group: string; subjects: string[] }[] | null;
  path: TutorStep[];
  photoId: string | null;
  published: boolean;
};
type Photo = { id: string; name: string; size: number; mimeType: string };

const KINDS: { value: TutorStep["kind"]; label: string }[] = [
  { value: "education", label: "Education" },
  { value: "research", label: "Research" },
  { value: "work", label: "Work" },
];
const textarea = "w-full rounded-xl border border-field bg-white px-3.5 py-2.5 text-[14px]";

/** Add-a-tutor button, for the top of the Tutors screen. */
export function TutorNewButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={btn.dark} onClick={() => setOpen(true)}>
        Add tutor
      </button>
      {open && <TutorDialog onClose={() => setOpen(false)} />}
    </>
  );
}

/** One tutor card, styled like the website's tutor card, with Edit and Delete. */
export function TutorCard({ t }: { t: TutorRow }) {
  const [open, setOpen] = useState(false);
  return (
    <article className="flex flex-col rounded-[1.25rem] bg-frame p-1.5">
      <div className="relative aspect-[4/4.7] overflow-hidden rounded-[1rem] bg-white">
        {t.photoId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/website-photos/${t.photoId}`} alt={t.name} className="size-full object-cover object-[50%_22%]" />
        ) : (
          <span className="grid size-full place-items-center text-4xl font-medium text-ghost">{t.name.charAt(0)}</span>
        )}
        {!t.published && <span className="absolute top-2.5 left-2.5"><Pill>Hidden</Pill></span>}
      </div>
      <div className="px-2 pt-3 pb-2">
        <p className="text-[0.95rem] font-medium text-ink">{t.name}</p>
        <p className="mt-0.5 line-clamp-2 text-[0.8rem] leading-snug text-muted">{t.headline}</p>
        {t.tags.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {t.tags.map((g) => (
              <li key={g} className="rounded-full bg-white px-2.5 py-0.5 text-[11px] text-ink">
                {g}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex items-center justify-end gap-2">
          <button type="button" className={btn.whiteSm} onClick={() => setOpen(true)}>
            Edit
          </button>
          <ActionButton
            className={btn.whiteSm}
            action={() => deleteTutor(t.id)}
            success="Tutor removed from the website."
            confirm={{ title: `Remove ${t.name}?`, body: "They're removed from the website's Tutors page. Staff records are not changed.", confirmLabel: "Remove", danger: true }}
          >
            Remove
          </ActionButton>
        </div>
      </div>
      {open && <TutorDialog tutor={t} onClose={() => setOpen(false)} />}
    </article>
  );
}

function linesOf(teaches: TutorRow["teaches"]) {
  return (teaches ?? []).map((g) => `${g.group}: ${g.subjects.join(", ")}`).join("\n");
}
function parseTeaches(text: string) {
  const groups = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [group, rest = ""] = l.split(":");
      return { group: (group ?? "").trim(), subjects: rest.split(",").map((s) => s.trim()).filter(Boolean) };
    })
    .filter((g) => g.group && g.subjects.length);
  return groups.length ? groups : null;
}

function TutorDialog({ tutor, onClose }: { tutor?: TutorRow; onClose: () => void }) {
  const [name, setName] = useState(tutor?.name ?? "");
  const [headline, setHeadline] = useState(tutor?.headline ?? "");
  const [tags, setTags] = useState((tutor?.tags ?? []).join(", "));
  const [teaches, setTeaches] = useState(linesOf(tutor?.teaches ?? null));
  const [steps, setSteps] = useState<TutorStep[]>(tutor?.path ?? []);
  const [photoId] = useState<string | null>(tutor?.photoId ?? null);
  const [newPhoto, setNewPhoto] = useState<Photo | null>(null);
  const [photoError, setPhotoError] = useState("");
  const [published, setPublished] = useState(tutor?.published ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, run] = useAction();
  const pickPhoto = async (file: File) => {
    const fd = new FormData();
    fd.set("file", file);
    const r = await uploadWebsitePhoto(fd);
    if (r.ok) {
      setNewPhoto(r.data as Photo);
      setPhotoError("");
    } else setPhotoError(r.error.message);
  };

  const setStep = (i: number, patch: Partial<TutorStep>) => setSteps(steps.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  return (
    <Dialog open onClose={onClose} title={tutor ? `Edit ${tutor.name}` : "Add a tutor"} wide>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const body = {
            name: name.trim(),
            headline: headline.trim(),
            tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
            teaches: parseTeaches(teaches),
            path: steps.filter((s) => s.title.trim()).map((s) => ({ kind: s.kind, title: s.title.trim(), place: s.place || null, when: s.when || null, note: s.note || null })),
            photoId: newPhoto?.id ?? photoId,
            published,
          };
          void run(() => saveTutor(tutor?.id ?? null, body), { success: tutor ? "Tutor saved." : "Tutor added.", onOk: onClose, onError: (x) => setErrors(x.fields ?? {}) });
        }}
      >
        <p className="text-[12.5px] text-muted">These details show on the website&rsquo;s Tutors page only.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" required error={errors.name}>
            {(id) => <input id={id} value={name} onChange={(e) => setName(e.target.value)} className={cx(inputCls)} />}
          </Field>
          <Field label="Headline" required error={errors.headline} hint="One line, e.g. M.Sc. Physics">
            {(id) => <input id={id} value={headline} onChange={(e) => setHeadline(e.target.value)} className={cx(inputCls)} />}
          </Field>
        </div>
        <Field label="Tags" hint="Separate with commas. The first shows on phones.">
          {(id) => <input id={id} value={tags} onChange={(e) => setTags(e.target.value)} className={cx(inputCls)} />}
        </Field>
        <Field label="Teaches" hint="One line per group: Group: subject, subject">
          {(id) => <textarea id={id} rows={3} value={teaches} onChange={(e) => setTeaches(e.target.value)} className={textarea} />}
        </Field>

        <div>
          <p className="mb-2 text-[12.5px] text-ink-soft">Qualifications and experience</p>
          <div className="grid gap-2">
            {steps.map((s, i) => (
              <div key={i} className="grid gap-2 rounded-xl bg-frame p-3 sm:grid-cols-[9rem_1fr_1fr]">
                <select value={s.kind} onChange={(e) => setStep(i, { kind: e.target.value as TutorStep["kind"] })} className={cx(inputCls, "h-10")}>
                  {KINDS.map((k) => (
                    <option key={k.value} value={k.value}>
                      {k.label}
                    </option>
                  ))}
                </select>
                <input placeholder="Title" value={s.title} onChange={(e) => setStep(i, { title: e.target.value })} className={cx(inputCls, "h-10")} />
                <input placeholder="Place (optional)" value={s.place ?? ""} onChange={(e) => setStep(i, { place: e.target.value })} className={cx(inputCls, "h-10")} />
                <input placeholder="When (optional)" value={s.when ?? ""} onChange={(e) => setStep(i, { when: e.target.value })} className={cx(inputCls, "h-10")} />
                <input placeholder="Note (optional)" value={s.note ?? ""} onChange={(e) => setStep(i, { note: e.target.value })} className={cx(inputCls, "h-10 sm:col-span-2")} />
                <button type="button" className="justify-self-end text-[12.5px] text-danger-ink" onClick={() => setSteps(steps.filter((_, j) => j !== i))}>
                  Remove step
                </button>
              </div>
            ))}
            <button type="button" className={btn.white} onClick={() => setSteps([...steps, { kind: "education", title: "", place: null, when: null, note: null }])}>
              Add a step
            </button>
          </div>
        </div>

        <div>
          <p className="mb-2 text-[12.5px] text-ink-soft">Photo</p>
          {(newPhoto || photoId) && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/website-photos/${newPhoto?.id ?? photoId}`} alt="" className="mb-3 h-28 w-24 rounded-xl object-cover object-[50%_22%]" />
          )}
          <PhotoDropzone onPick={pickPhoto} error={photoError} />
        </div>


        <label className="flex items-center justify-between gap-3 text-[14px]">
          <span>
            Show on the website
            <span className="block text-[12px] text-muted">Hidden tutors stay in this list but not on the site</span>
          </span>
          <Toggle checked={published} label="Show on the website" onChange={setPublished} />
        </label>

        <div className="flex justify-end gap-2">
          <button type="button" className={btn.white} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={btn.dark} disabled={pending || !name.trim() || !headline.trim()}>
            {pending && <span className="spinner" />}
            {tutor ? "Save tutor" : "Add tutor"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
