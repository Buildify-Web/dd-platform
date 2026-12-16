import type { Tone } from "@/content/courses";
import type { ProfileStep, Tutor } from "@/content/people";

/**
 * The tutors on the Tutors page, managed in the admin portal (Website content → Tutors). Read on every
 * request, so an admin change shows on the next page load. Photos are served by /api/tutor-photos.
 */
const TONES: Tone[] = ["brand", "ink", "sun", "sage"];

type BackendTutor = {
  id: string;
  name: string;
  headline: string;
  tags: string[];
  teaches: { group: string; subjects: string[] }[] | null;
  path: ProfileStep[];
  photo: string | null;
};

export async function getTutors(): Promise<Tutor[]> {
  const backend = process.env.BACKEND_API_URL;
  if (!backend) return [];
  try {
    const res = await fetch(new URL("/v1/public/content/tutors", backend), { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    const body = (await res.json()) as { rows?: BackendTutor[] };
    return (body.rows ?? []).map((t, i) => ({
      id: t.id,
      name: t.name,
      headline: t.headline,
      tags: t.tags,
      photo: t.photo ? `/api/tutor-photos/${t.id}` : null,
      ...(t.teaches ? { teaches: t.teaches } : {}),
      path: t.path,
      tone: TONES[i % TONES.length]!,
    }));
  } catch {
    return [];
  }
}
