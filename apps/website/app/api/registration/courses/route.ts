import { NextResponse, type NextRequest } from "next/server";
import { BOARD_OPTIONS, LEARNING_OPTIONS, REG_GRADES } from "@/lib/registration";

function json(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

const GRADE_VALUES: readonly string[] = REG_GRADES.map((g) => g.value);
const BOARD_VALUES: readonly string[] = BOARD_OPTIONS.map((b) => b.value);
const LEARNING_VALUES: readonly string[] = LEARNING_OPTIONS.map((m) => m.value);

/** Courses for one grade, board and session type, for the registration form's course list. */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const grade = sp.get("grade") ?? "";
  const board = sp.get("board") ?? "";
  const learningMode = sp.get("learningMode") ?? "";
  if (!GRADE_VALUES.includes(grade)) return json({ error: "Choose a valid grade." }, 422);
  if (!BOARD_VALUES.includes(board)) return json({ error: "Choose a valid board." }, 422);
  if (!LEARNING_VALUES.includes(learningMode)) return json({ error: "Choose a valid session type." }, 422);

  const backend = process.env.BACKEND_API_URL;
  if (!backend) {
    // Without this the form would show "no courses" and hide the real problem.
    console.error("[registration] BACKEND_API_URL is not set; the course list can't load");
    return json({ error: "The course list isn’t available right now. Please try again later." }, 503);
  }

  try {
    const url = new URL("/v1/public/intake/courses", backend);
    url.searchParams.set("grade", grade);
    url.searchParams.set("board", board);
    url.searchParams.set("learningMode", learningMode);
    const res = await fetch(url, {
      headers: { "X-Internal-Key": process.env.WEBSITE_INTERNAL_API_KEY ?? "" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!res.ok) return json({ error: "We couldn’t load the courses. Please try again." }, 502);
    return json(await res.json(), 200);
  } catch {
    return json({ error: "We couldn’t load the courses. Please try again." }, 502);
  }
}
