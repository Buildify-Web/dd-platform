import type { VideoFeedback } from "@/content/video-feedback";

/**
 * The student feedback videos ("Hear it from our students"), managed in the admin portal (Website content →
 * Review). Read on every request, so an admin change shows on the next page load. Videos are served by
 * /api/website-videos.
 */
type BackendFeedback = { id: string; student: string; headline: string; points: string[]; rating: number; video: string | null };

export async function getFeedbackVideos(): Promise<VideoFeedback[]> {
  const backend = process.env.BACKEND_API_URL;
  if (!backend) return [];
  try {
    const res = await fetch(new URL("/v1/public/content/website-feedback", backend), { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    const body = (await res.json()) as { rows?: BackendFeedback[] };
    return (body.rows ?? []).flatMap((f) => {
      const videoId = f.video?.split("/").pop() ?? null;
      if (!videoId) return [];
      return [{ id: f.id, video: `/api/website-videos/${videoId}`, student: f.student, headline: f.headline, points: f.points, rating: f.rating }];
    });
  } catch {
    return [];
  }
}
