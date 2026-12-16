import type { Metadata } from "next";
import { AssignmentsView } from "@/components/teaching/AssignmentsView";
import type { SearchParams } from "@/lib/api";
import { requireStaff } from "@/lib/portal";

export const metadata: Metadata = { title: "Assignments" };

export default async function AssignmentsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireStaff("/staff/assignments");
  return <AssignmentsView portal="staff" sp={await searchParams} />;
}
