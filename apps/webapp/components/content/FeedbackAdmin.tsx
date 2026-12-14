"use client";

import { useState } from "react";
import { deleteWebsiteFeedback, saveWebsiteFeedback, uploadWebsiteVideo } from "@/lib/actions";
import { ActionButton, Dialog, Field, Toggle, useAction } from "@/components/ui/client";
import { btn, cx, inputCls, Pill } from "@/components/ui/kit";
import { PhotoDropzone } from "./PhotoDropzone";

export type FeedbackRow = { id: string; student: string; headline: string; points: string[]; rating: number; videoId: string | null; published: boolean };
type Video = { id: string; name: string; size: number; mimeType: string };
const textarea = "w-full rounded-xl border border-field bg-white px-3.5 py-2.5 text-[14px]";

/** Add-a-feedback button, for the top of the Review screen. */
export function FeedbackNewButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={btn.dark} onClick={() => setOpen(true)}>
        Add feedback
      </button>
      {open && <FeedbackDialog onClose={() => setOpen(false)} />}
    </>
  );
}

/** One student's feedback card: the video, the headline and points, with Edit and Remove. */
export function FeedbackCard({ f }: { f: FeedbackRow }) {
  const [open, setOpen] = useState(false);
  return (
    <article className="flex flex-col rounded-[1.25rem] bg-frame p-1.5">
      <div className="relative aspect-[9/14] overflow-hidden rounded-[1rem] bg-ink">
        {f.videoId ? (
          // eslint-disable-next-line jsx-a11y/media-has-caption
          <video src={`/api/website-videos/${f.videoId}`} preload="metadata" muted playsInline controls className="size-full object-cover" />
        ) : (
          <span className="grid size-full place-items-center text-[13px] text-white/70">No video yet</span>
        )}
        {!f.published && (
          <span className="absolute top-2.5 left-2.5">
            <Pill>Hidden</Pill>
          </span>
        )}
      </div>
      <div className="px-2 pt-3 pb-2">
        <p className="text-[0.95rem] font-medium text-ink">{f.student}</p>
        <p className="mt-0.5 text-[0.8rem] leading-snug text-ink-soft">{f.headline}</p>
        <p className="mt-1 text-[11.5px] text-muted">{"★".repeat(f.rating)}</p>
        <div className="mt-3 flex items-center justify-end gap-2">
          <button type="button" className={btn.whiteSm} onClick={() => setOpen(true)}>
            Edit
          </button>
          <ActionButton
            className={btn.whiteSm}
            action={() => deleteWebsiteFeedback(f.id)}
            success="Feedback removed from the website."
            confirm={{ title: `Remove ${f.student}'s feedback?`, body: "It's removed from the website's feedback section. Nothing else changes.", confirmLabel: "Remove", danger: true }}
          >
            Remove
          </ActionButton>
        </div>
      </div>
      {open && <FeedbackDialog feedback={f} onClose={() => setOpen(false)} />}
    </article>
  );
}

function FeedbackDialog({ feedback, onClose }: { feedback?: FeedbackRow; onClose: () => void }) {
  const [student, setStudent] = useState(feedback?.student ?? "");
  const [headline, setHeadline] = useState(feedback?.headline ?? "");
  const [points, setPoints] = useState((feedback?.points ?? []).join("\n"));
  const [rating, setRating] = useState(String(feedback?.rating ?? 5));
  const [videoId, setVideoId] = useState<string | null>(feedback?.videoId ?? null);
  const [videoName, setVideoName] = useState<string | null>(null);
  const [published, setPublished] = useState(feedback?.published ?? true);
  const [videoError, setVideoError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, run] = useAction();

  const pickVideo = async (file: File) => {
    const fd = new FormData();
    fd.set("file", file);
    const r = await uploadWebsiteVideo(fd);
    if (r.ok) {
      setVideoId((r.data as Video).id);
      setVideoName((r.data as Video).name);
      setVideoError("");
    } else setVideoError(r.error.message);
  };

  return (
    <Dialog open onClose={onClose} title={feedback ? `Edit ${feedback.student}'s feedback` : "Add student feedback"} wide>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const body = {
            student: student.trim(),
            headline: headline.trim(),
            points: points.split("\n").map((p) => p.trim()).filter(Boolean),
            rating: Number(rating),
            videoId,
            published,
          };
          void run(() => saveWebsiteFeedback(feedback?.id ?? null, body), { success: feedback ? "Saved." : "Added.", onOk: onClose, onError: (x) => setErrors(x.fields ?? {}) });
        }}
      >
        <p className="text-[12.5px] text-muted">These show in the website&rsquo;s &ldquo;Hear it from our students&rdquo; section only.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Student" required error={errors.student}>
            {(id) => <input id={id} value={student} onChange={(e) => setStudent(e.target.value)} className={cx(inputCls)} />}
          </Field>
          <Field label="Rating" error={errors.rating}>
            {(id) => (
              <select id={id} value={rating} onChange={(e) => setRating(e.target.value)} className={cx(inputCls, "h-11")}>
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} star{n === 1 ? "" : "s"}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <Field label="Headline" required error={errors.headline} hint="One line that sums up the video">
          {(id) => <input id={id} value={headline} onChange={(e) => setHeadline(e.target.value)} className={cx(inputCls)} />}
        </Field>
        <Field label="Key points" required error={errors.points} hint="One point per line, up to 4">
          {(id) => <textarea id={id} rows={4} value={points} onChange={(e) => setPoints(e.target.value)} className={textarea} />}
        </Field>

        <div>
          <p className="mb-2 text-[12.5px] text-ink-soft">Video</p>
          {videoName ? (
            <p className="mb-2 text-[12.5px] text-ink">Selected: <span className="font-medium">{videoName}</span></p>
          ) : videoId ? (
            <p className="mb-2 text-[12.5px] text-muted">A video is attached. Choose another to replace it.</p>
          ) : null}
          <PhotoDropzone onPick={pickVideo} error={videoError} title="Choose a video" hint="MP4 · max 10 MB" accept="video/mp4" />
        </div>

        <label className="flex items-center justify-between gap-3 text-[14px]">
          <span>
            Show on the website
            <span className="block text-[12px] text-muted">Hidden feedback stays in this list but not on the site</span>
          </span>
          <Toggle checked={published} label="Show on the website" onChange={setPublished} />
        </label>

        <div className="flex justify-end gap-2">
          <button type="button" className={btn.white} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={btn.dark} disabled={pending}>
            {pending && <span className="spinner" />}
            {feedback ? "Save" : "Add"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
