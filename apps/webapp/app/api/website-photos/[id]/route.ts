import { NextResponse } from "next/server";

/** Shows a website photo (tutors) in the admin, from the website's own photo table. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const backend = (process.env.BACKEND_API_URL || "http://localhost:4000").replace(/\/$/, "");
  if (!UUID.test(id)) return new NextResponse("Not found", { status: 404 });
  try {
    const r = await fetch(`${backend}/v1/public/content/photos/${id}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!r.ok || !r.body) return new NextResponse("Not found", { status: 404 });
    return new NextResponse(r.body, {
      headers: { "Content-Type": r.headers.get("content-type") ?? "image/webp", "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
