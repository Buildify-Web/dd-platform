import type { Metadata } from "next";
import { AnnouncementList } from "@/components/comms/AnnouncementList";
import { param, type SearchParams } from "@/lib/api";
import { requireStaff } from "@/lib/portal";

export const metadata: Metadata = { title: "Class notices" };

export default async function NoticesPage({ searchParams }: { searchParams: SearchParams }) {
  await requireStaff("/staff/notices");
  const sp = await searchParams;
  const size = [10, 15, 20].includes(Number(param(sp.size))) ? Number(param(sp.size)) : 10;
  const page = Math.max(1, Number(param(sp.page)) || 1);
  return <AnnouncementList portal="staff" paged page={page} size={size} />;
}
