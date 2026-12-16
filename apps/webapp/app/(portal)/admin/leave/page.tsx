import type { Metadata } from "next";
import { ApprovalsView } from "../approvals/page";
import type { SearchParams } from "@/lib/api";

export const metadata: Metadata = { title: "Leave requests" };

/** "Leave requests" in the Main menu: a standalone Leave Request screen, not inside Approvals. */
export default async function LeavePage({ searchParams }: { searchParams: SearchParams }) {
  return <ApprovalsView searchParams={searchParams} standalone />;
}
