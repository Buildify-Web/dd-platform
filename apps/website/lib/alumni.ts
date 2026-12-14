import type { Profile, ProfileStep } from "@/content/people";

/**
 * The former students on the Alumni page, managed in the admin portal (Website content → Alumni). Read on
 * every request, so an admin change shows on the next page load. Photos are served by /api/site-photos.
 */
type BackendAlumnus = { id: string; name: string; headline: string; tags: string[]; path: ProfileStep[]; photo: string | null };

export async function getAlumni(): Promise<Profile[]> {
  const backend = process.env.BACKEND_API_URL;
  if (!backend) return [];
  try {
    const res = await fetch(new URL("/v1/public/content/website-alumni", backend), { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    const body = (await res.json()) as { rows?: BackendAlumnus[] };
    return (body.rows ?? []).map((a) => {
      const photoId = a.photo?.split("/").pop() ?? null;
      return { id: a.id, name: a.name, headline: a.headline, tags: a.tags, path: a.path, photo: photoId ? `/api/site-photos/${photoId}` : null };
    });
  } catch {
    return [];
  }
}
