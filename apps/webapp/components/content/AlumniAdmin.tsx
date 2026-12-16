"use client";

import { useState } from "react";
import { PhotoDropzone } from "./PhotoDropzone";
import { deleteWebsiteAlumnus, saveWebsiteAlumnus, uploadWebsitePhoto } from "@/lib/actions";
import { ActionButton, Dialog, Field, Toggle, useAction } from "@/components/ui/client";
import { btn, cx, inputCls, Pill } from "@/components/ui/kit";

export type AlumnusStep = { kind: "education" | "research" | "work"; title: string; place: string | null; when: string | null; note: string | null };
export type AlumnusRow = { id: string; name: string; headline: string; tags: string[]; path: AlumnusStep[]; photoId: string | null; published: boolean };
type Photo = { id: string; name: string; size: number; mimeType: string };

const KINDS: { value: AlumnusStep["kind"]; label: string }[] = [
  { value: "education", label: "Education" },
  { value: "research", label: "Research" },
  { value: "work", label: "Work" },
];

/** Add-a-former-student button, for the top of the Alumni screen. */
export function AlumnusNewButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={btn.dark} onClick={() => setOpen(true)}>
        Add alumnus
      </button>
      {open && <AlumnusDialog onClose={() => setOpen(false)} />}
    </>
  );
}

/** One former student's card, laid out like the website's alumni card, with Edit and Remove. */
export function AlumnusCard({ a }: { a: AlumnusRow }) {
  const [open, setOpen] = useState(false);
  return (
    <article className="flex flex-col rounded-[1.25rem] bg-frame p-1.5">
      <div className="relative aspect-[4/4.7] overflow-hidden rounded-[1rem] bg-white">
        {a.photoId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/website-photos/${a.photoId}`} alt={a.name} className="size-full object-cover object-[50%_22%]" />
        ) : (
          <span className="grid size-full place-items-center text-4xl font-medium text-ghost">{a.name.charAt(0)}</span>
        )}
        {!a.published && (
          <span className="absolute top-2.5 left-2.5">
            <Pill>Hidden</Pill>
          </span>
        )}
      </div>
      <div className="px-2 pt-3 pb-2">
        <p className="text-[0.95rem] font-medium text-ink">{a.name}</p>
        <p className="mt-0.5 line-clamp-2 text-[0.8rem] leading-snug text-muted">{a.headline}</p>
        {a.tags.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {a.tags.map((g) => (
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
            action={() => deleteWebsiteAlumnus(a.id)}
            success="Removed from the website's alumni."
            confirm={{ title: `Remove ${a.name}?`, body: "They're removed from the website's Alumni page. Student records are not changed.", confirmLabel: "Remove", danger: true }}
          >
            Remove
          </ActionButton>
        </div>
      </div>
      {open && <AlumnusDialog alumnus={a} onClose={() => setOpen(false)} />}
    </article>
  );
}

function AlumnusDialog({ alumnus, onClose }: { alumnus?: AlumnusRow; onClose: () => void }) {
  const [name, setName] = useState(alumnus?.name ?? "");
  const [headline, setHeadline] = useState(alumnus?.headline ?? "");
  const [tags, setTags] = useState((alumnus?.tags ?? []).join(", "));
  const [steps, setSteps] = useState<AlumnusStep[]>(alumnus?.path ?? []);
  const [photoId, setPhotoId] = useState<string | null>(alumnus?.photoId ?? null);
  const [published, setPublished] = useState(alumnus?.published ?? true);
  const [photoError, setPhotoError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, run] = useAction();
  const pickPhoto = async (file: File) => {
    const fd = new FormData();
    fd.set("file", file);
    const r = await uploadWebsitePhoto(fd);
    if (r.ok) {
      setPhotoId((r.data as Photo).id);
      setPhotoError("");
    } else setPhotoError(r.error.message);
  };
  const setStep = (i: number, patch: Partial<AlumnusStep>) => setSteps(steps.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  return (
    <Dialog open onClose={onClose} title={alumnus ? `Edit ${alumnus.name}` : "Add a former student"} wide>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const body = {
            name: name.trim(),
            headline: headline.trim(),
            tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
            path: steps.filter((s) => s.title.trim()).map((s) => ({ kind: s.kind, title: s.title.trim(), place: s.place || null, when: s.when || null, note: s.note || null })),
            photoId,
            published,
          };
          void run(() => saveWebsiteAlumnus(alumnus?.id ?? null, body), { success: alumnus ? "Saved." : "Added.", onOk: onClose, onError: (x) => setErrors(x.fields ?? {}) });
        }}
      >
        <p className="text-[12.5px] text-muted">These details show on the website&rsquo;s Alumni page only.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" required error={errors.name}>
            {(id) => <input id={id} value={name} onChange={(e) => setName(e.target.value)} className={cx(inputCls)} />}
          </Field>
          <Field label="Headline" required error={errors.headline} hint="e.g. MBBS, final year · College name">
            {(id) => <input id={id} value={headline} onChange={(e) => setHeadline(e.target.value)} className={cx(inputCls)} />}
          </Field>
        </div>
        <Field label="Tags" hint="Separate with commas, e.g. Batch of 2023, Medicine">
          {(id) => <input id={id} value={tags} onChange={(e) => setTags(e.target.value)} className={cx(inputCls)} />}
        </Field>

        <div>
          <p className="mb-2 text-[12.5px] text-ink-soft">Journey after Class 12</p>
          <div className="grid gap-2">
            {steps.map((s, i) => (
              <div key={i} className="grid gap-2 rounded-xl bg-frame p-3 sm:grid-cols-[9rem_1fr_1fr]">
                <select value={s.kind} onChange={(e) => setStep(i, { kind: e.target.value as AlumnusStep["kind"] })} className={cx(inputCls, "h-10")}>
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
            <button type="button" className={btn.white} onClick={() => setSteps([...steps, { kind: "work", title: "", place: null, when: null, note: null }])}>
              Add a step
            </button>
          </div>
        </div>

        <div>
          <p className="mb-2 text-[12.5px] text-ink-soft">Photo</p>
          {photoId && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/website-photos/${photoId}`} alt="" className="mb-3 h-28 w-24 rounded-xl object-cover object-[50%_22%]" />
          )}
          <PhotoDropzone onPick={pickPhoto} error={photoError} />
        </div>

        <label className="flex items-center justify-between gap-3 text-[14px]">
          <span>
            Show on the website
            <span className="block text-[12px] text-muted">Hidden entries stay in this list but not on the site</span>
          </span>
          <Toggle checked={published} label="Show on the website" onChange={setPublished} />
        </label>

        <div className="flex justify-end gap-2">
          <button type="button" className={btn.white} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={btn.dark} disabled={pending || !name.trim() || !headline.trim()}>
            {pending && <span className="spinner" />}
            {alumnus ? "Save" : "Add"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
