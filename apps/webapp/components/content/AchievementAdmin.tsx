"use client";

import { useState } from "react";
import { PhotoDropzone } from "./PhotoDropzone";
import { GRADES, gradeLabel } from "@dd/shared/domain";
import { deleteWebsiteAchievement, saveWebsiteAchievement, uploadWebsitePhoto } from "@/lib/actions";
import { ActionButton, Dialog, Field, Toggle, useAction } from "@/components/ui/client";
import { btn, cx, inputCls, Pill } from "@/components/ui/kit";
import { ITrophy } from "@/components/portal/icons";

export type AchievementRow = {
  id: string;
  category: string;
  award: string;
  student: string;
  grade: string;
  year: number;
  photoId: string | null;
  published: boolean;
};
type Photo = { id: string; name: string; size: number; mimeType: string };

/** Add-an-achievement button, for the top of the Achievements screen. */
export function AchievementNewButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={btn.dark} onClick={() => setOpen(true)}>
        Add achievement
      </button>
      {open && <AchievementDialog onClose={() => setOpen(false)} />}
    </>
  );
}

/** One achievement card, laid out like the website's olympiad card, with Edit and Remove. */
export function AchievementCard({ a }: { a: AchievementRow }) {
  const [open, setOpen] = useState(false);
  return (
    <article className="flex flex-col rounded-[1.25rem] bg-frame p-1.5">
      <div className="relative aspect-[16/8.5] overflow-hidden rounded-[1rem] bg-[#dce8cf]">
        {a.photoId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/website-photos/${a.photoId}`} alt={`${a.student}, ${a.award}`} className="size-full object-cover" />
        ) : (
          <span className="grid size-full place-items-center text-brand">
            <ITrophy className="size-12" />
          </span>
        )}
        {!a.published && (
          <span className="absolute top-2.5 left-2.5">
            <Pill>Hidden</Pill>
          </span>
        )}
      </div>
      <div className="px-2 pt-3 pb-2">
        <div className="flex flex-wrap gap-1.5">
          <span className="rounded-full border border-current px-2.5 py-0.5 text-[11px] text-ink-soft">{a.category}</span>
          <span className="rounded-full border border-current px-2.5 py-0.5 text-[11px] text-ink-soft">{a.year}</span>
        </div>
        <p className="mt-2 text-[0.95rem] font-medium text-ink">{a.award}</p>
        <p className="mt-0.5 text-[0.8rem] text-muted">
          {a.student} · {gradeLabel(a.grade as (typeof GRADES)[number])}
        </p>
        <div className="mt-3 flex items-center justify-end gap-2">
          <button type="button" className={btn.whiteSm} onClick={() => setOpen(true)}>
            Edit
          </button>
          <ActionButton
            className={btn.whiteSm}
            action={() => deleteWebsiteAchievement(a.id)}
            success="Achievement removed from the website."
            confirm={{ title: `Remove ${a.award}?`, body: "It's removed from the website's Achievements page. Nothing else changes.", confirmLabel: "Remove", danger: true }}
          >
            Remove
          </ActionButton>
        </div>
      </div>
      {open && <AchievementDialog achievement={a} onClose={() => setOpen(false)} />}
    </article>
  );
}

function AchievementDialog({ achievement, onClose }: { achievement?: AchievementRow; onClose: () => void }) {
  const [category, setCategory] = useState(achievement?.category ?? "");
  const [award, setAward] = useState(achievement?.award ?? "");
  const [student, setStudent] = useState(achievement?.student ?? "");
  const [grade, setGrade] = useState(achievement?.grade ?? "");
  const [year, setYear] = useState(String(achievement?.year ?? new Date().getFullYear()));
  const [photoId, setPhotoId] = useState<string | null>(achievement?.photoId ?? null);
  const [published, setPublished] = useState(achievement?.published ?? true);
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

  return (
    <Dialog open onClose={onClose} title={achievement ? "Edit achievement" : "Add an achievement"} wide>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const body = { category: category.trim(), award: award.trim(), student: student.trim(), grade, year: Number(year), photoId, published };
          void run(() => saveWebsiteAchievement(achievement?.id ?? null, body), {
            success: achievement ? "Achievement saved." : "Achievement added.",
            onOk: onClose,
            onError: (x) => setErrors(x.fields ?? {}),
          });
        }}
      >
        <p className="text-[12.5px] text-muted">These cards show on the website&rsquo;s Achievements page only.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" required error={errors.category} hint="e.g. Maths Olympiad">
            {(id) => <input id={id} value={category} onChange={(e) => setCategory(e.target.value)} className={cx(inputCls)} />}
          </Field>
          <Field label="Year" required error={errors.year}>
            {(id) => <input id={id} type="number" min={2000} max={2100} value={year} onChange={(e) => setYear(e.target.value)} className={cx(inputCls)} />}
          </Field>
        </div>
        <Field label="Award" required error={errors.award} hint="e.g. Gold Medal — Zonal Rank 2">
          {(id) => <input id={id} value={award} onChange={(e) => setAward(e.target.value)} className={cx(inputCls)} />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Student or team" required error={errors.student} hint="e.g. Meera Sundaram or Team Grade 8">
            {(id) => <input id={id} value={student} onChange={(e) => setStudent(e.target.value)} className={cx(inputCls)} />}
          </Field>
          <Field label="Grade" required error={errors.grade}>
            {(id) => (
              <select id={id} value={grade} onChange={(e) => setGrade(e.target.value)} className={cx(inputCls, "h-11")}>
                <option value="">Choose a grade</option>
                {GRADES.map((g) => (
                  <option key={g} value={g}>
                    {gradeLabel(g)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>

        <div>
          <p className="mb-2 text-[12.5px] text-ink-soft">Photo (optional)</p>
          {photoId && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/website-photos/${photoId}`} alt="" className="mb-3 h-28 w-48 rounded-xl object-cover" />
          )}
          <PhotoDropzone onPick={pickPhoto} error={photoError} />
        </div>

        <label className="flex items-center justify-between gap-3 text-[14px]">
          <span>
            Show on the website
            <span className="block text-[12px] text-muted">Hidden achievements stay in this list but not on the site</span>
          </span>
          <Toggle checked={published} label="Show on the website" onChange={setPublished} />
        </label>

        <div className="flex justify-end gap-2">
          <button type="button" className={btn.white} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={btn.dark} disabled={pending}>
            {pending && <span className="spinner" />}
            {achievement ? "Save achievement" : "Add achievement"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
