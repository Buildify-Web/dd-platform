import type { Metadata } from "next";
import { AnnouncementList } from "@/components/comms/AnnouncementList";
import { param, type SearchParams } from "@/lib/api";
import { requireAdmin } from "@/lib/portal";

export const metadata: Metadata = { title: "Announcements" };

export default async function AnnouncementsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin("/admin/announcements");
  const sp = await searchParams;
  const size = [15, 20, 25].includes(Number(param(sp.size))) ? Number(param(sp.size)) : 15;
  const page = Math.max(1, Number(param(sp.page)) || 1);
  return <AnnouncementList portal="admin" paged page={page} size={size} />;
}
