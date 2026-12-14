import { NextResponse } from "next/server";

/** Plays a feedback video in the admin preview. Passes Range requests through so the player can seek. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PASS = ["content-type", "content-length", "content-range", "accept-ranges"];

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const backend = (process.env.BACKEND_API_URL || "http://localhost:4000").replace(/\/$/, "");
  if (!UUID.test(id)) return new NextResponse("Not found", { status: 404 });
  const range = request.headers.get("range");
  try {
    const r = await fetch(`${backend}/v1/public/content/website-videos/${id}`, {
      cache: "no-store",
      headers: range ? { range } : undefined,
      signal: AbortSignal.timeout(60000),
    });
    if (!r.body || (r.status !== 200 && r.status !== 206)) return new NextResponse("Not found", { status: 404 });
    const headers = new Headers({ "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" });
    for (const h of PASS) {
      const v = r.headers.get(h);
      if (v) headers.set(h, v);
    }
    return new NextResponse(r.body, { status: r.status, headers });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
