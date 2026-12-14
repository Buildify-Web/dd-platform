import type { GalleryItem } from "@/content/gallery";

/**
 * The Gallery page photos, managed in the admin portal (Website content → Gallery test). Read on every request,
 * so an admin change shows on the next page load. Photos are served by /api/site-photos.
 */
type BackendPhoto = { id: string; caption: string; album: string; width: number; height: number; photo: string };

export async function getGalleryItems(): Promise<GalleryItem[]> {
  const backend = process.env.BACKEND_API_URL;
  if (!backend) return [];
  try {
    const res = await fetch(new URL("/v1/public/content/website-gallery", backend), { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    const body = (await res.json()) as { rows?: BackendPhoto[] };
    return (body.rows ?? []).map((g) => {
      const photoId = g.photo.split("/").pop() ?? "";
      return { id: g.id, caption: g.caption, album: g.album as GalleryItem["album"], width: g.width, height: g.height, photo: `/api/site-photos/${photoId}` };
    });
  } catch {
    return [];
  }
}
