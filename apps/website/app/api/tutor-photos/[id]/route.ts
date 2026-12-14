import { NextResponse } from "next/server";

/** Serves one tutor's photo from the backend, so the site shows it from its own domain. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const backend = process.env.BACKEND_API_URL;
  if (!backend || !UUID.test(id)) return new NextResponse("Not found", { status: 404 });
  try {
    const res = await fetch(new URL(`/v1/public/content/tutors/${id}/photo`, backend), { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok || !res.body) return new NextResponse("Not found", { status: 404 });
    return new NextResponse(res.body, {
      headers: {
        "Content-Type": res.headers.get("content-type") ?? "image/webp",
        "Cache-Control": "public, max-age=300",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
