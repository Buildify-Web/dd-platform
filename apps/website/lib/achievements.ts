/**
 * The olympiad achievement cards on the Achievements page, managed in the admin portal (Website content →
 * Achievements). Read on every request, so an admin change shows on the next page load.
 */
export type OlympiadCard = {
  id: string;
  category: string;
  award: string;
  student: string;
  grade: string;
  year: number;
  photo: string | null;
};

type BackendCard = Omit<OlympiadCard, "photo"> & { photo: string | null };

export async function getOlympiadCards(): Promise<OlympiadCard[]> {
  const backend = process.env.BACKEND_API_URL;
  if (!backend) return [];
  try {
    const res = await fetch(new URL("/v1/public/content/website-achievements", backend), { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    const body = (await res.json()) as { rows?: BackendCard[] };
    return (body.rows ?? []).map((a) => {
      const photoId = a.photo?.split("/").pop() ?? null;
      return { ...a, photo: photoId ? `/api/site-photos/${photoId}` : null };
    });
  } catch {
    return [];
  }
}
