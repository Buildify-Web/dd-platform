import { istDate } from "@dd/shared/domain";
import type { Metadata } from "next";
import { AdminTimetable } from "@/components/timetable/AdminTimetable";
import { param, type SearchParams } from "@/lib/api";
import { requireAdmin } from "@/lib/portal";

export const metadata: Metadata = { title: "Time table" };

/** Every tutor's timetable, and who takes each class on the chosen date (?date=YYYY-MM-DD, default today). */
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin("/admin/timetable");
  const sp = await searchParams;
  const raw = param(sp.date);
  const date = raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : istDate();
  const slot = param(sp.slot);
  const size = [5, 10, 15].includes(Number(param(sp.size))) ? Number(param(sp.size)) : 10;
  const page = Math.max(1, Number(param(sp.page)) || 1);
  return <AdminTimetable date={date} highlightSlot={slot || undefined} query={param(sp.q) ?? ""} page={page} size={size} />;
}
