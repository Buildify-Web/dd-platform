import type { Metadata } from "next";
import Link from "next/link";
import { ICheckSquare } from "@/components/portal/icons";
import { btn, Card, Empty, LinkTabs, PageHeader, Person, Pill, PillTabs, Table, td, th } from "@/components/ui/kit";
import { api, param, qs, type SearchParams } from "@/lib/api";
import { requireAdmin } from "@/lib/portal";
import { LeaveActions } from "./LeaveActions";
import { CompetitionActions } from "./CompetitionActions";
import { TeachingActions } from "./TeachingActions";
import { TeachingChanges } from "./TeachingChanges";

export const metadata: Metadata = { title: "Approvals" };

type Item = {
  id: string;
  code?: string;
  status: string;
  submittedAt: string;
  name: string;
  detail: string;
  mobile?: string | null;
  grade?: string;
  kind?: string;
  /** Class days: postpone / prepone / cancel. */
  requestKind?: string;
  newStart?: string | null;
  newEnd?: string | null;
  fromDate?: string;
  toDate?: string;
  days?: number;
  reason?: string;
  decisionNote?: string | null;
  /** Teaching changes: "add" / "remove" for a waiting request, "keep" = what they asked to teach once decided. */
  changes?: { kind: "add" | "remove" | "keep"; grade: string; course: string; subject: string }[];
  /** Competition sign-ups: the events picked, whether transport is wanted, and the total. */
  events?: string[];
  transport?: boolean;
  total?: number;
};
type Data = { counts: { students: number; staff: number; enrolment: number; leave: number; teaching: number; classDays: number; competitions: number }; items: Item[] };
type Tab = "students" | "staff" | "enrolment" | "leave" | "teaching" | "classes" | "competitions";
const money = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** Class days: a holiday shows one date; a postpone or prepone shows where the class moves to. */
const classWhen = (i: Item) => (i.requestKind === "CANCEL" ? i.fromDate : `${i.fromDate} → ${i.toDate ?? ""}, ${i.newStart ?? ""}–${i.newEnd ?? ""}`);
const classWord = (k?: string) => (k === "CANCEL" ? "Holiday" : k === "PREPONE" ? "Prepone" : "Postpone");

const when = (iso: string) => {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "1 day ago" : `${days} days ago`;
};
const statusPill = (s: string) =>
  s === "APPROVED" ? <Pill tone="green">Approved</Pill> : s === "REJECTED" ? <Pill tone="red">Rejected</Pill> : s === "INFO_REQUESTED" ? <Pill tone="blue">Info requested</Pill> : <Pill tone="sun">Pending</Pill>;

/** Everything waiting for the admin: registrations, course changes, leave, teaching changes. */
export default async function ApprovalsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin("/admin/approvals");
  const sp = await searchParams;
  const tab = (["students", "staff", "enrolment", "leave", "teaching", "classes", "competitions"].includes(param(sp.tab)) ? param(sp.tab) : "students") as Tab;
  const status = param(sp.status) === "decided" ? "decided" : "pending";
  const d = await api<Data>(`/v1/approvals${qs({ tab, status })}`);
  const href = (t: string, s = status) => `/admin/approvals${qs({ tab: t, status: s === "pending" ? "" : s })}`;
  const reviewHref = (i: Item) => (tab === "enrolment" ? `/admin/approvals/enrolment/${i.id}` : `/admin/approvals/registrations/${i.id}`);

  return (
    <>
      <PageHeader title="Approvals" crumb="Main menu / Approvals" note="Registrations, course changes and teaching changes take effect only after approval." />
      <Card pad={false}>
        <div className="px-4 pt-2 sm:px-5">
          <LinkTabs
            active={tab}
            tabs={[
              { key: "students", label: "Student registrations", href: href("students"), count: d.counts.students },
              { key: "staff", label: "Staff registrations", href: href("staff"), count: d.counts.staff },
              { key: "enrolment", label: "Enrolment changes", href: href("enrolment"), count: d.counts.enrolment },
              { key: "leave", label: "Leave", href: href("leave"), count: d.counts.leave },
              { key: "teaching", label: "Teaching changes", href: href("teaching"), count: d.counts.teaching },
              { key: "competitions", label: "Competitions", href: href("competitions"), count: d.counts.competitions },
            ]}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
          <PillTabs active={status} tabs={[{ key: "pending", label: "Waiting", href: href(tab, "pending") }, { key: "decided", label: "Decided", href: href(tab, "decided") }]} />
        </div>
        {d.items.length === 0 ? (
          <Empty title={status === "pending" ? "Nothing waiting here" : "No decisions yet"} icon={<ICheckSquare className="size-5" />}>
            {status === "pending" ? "New requests from the app and staff appear here, and you're notified." : "Approved and rejected requests appear here."}
          </Empty>
        ) : (
          <div className="px-4 pb-2 sm:px-5">
            <Table>
              <thead>
                <tr>
                  <th className={th}>{tab === "leave" ? "Who" : tab === "enrolment" || tab === "competitions" ? "Student" : tab === "teaching" || tab === "classes" ? "Teacher" : "Applicant"}</th>
                  <th className={th}>{tab === "leave" ? "Dates" : tab === "enrolment" ? "Change" : tab === "teaching" ? "Changes" : tab === "classes" ? "Class" : tab === "competitions" ? "Competition" : "Details"}</th>
                  <th className={th}>{tab === "leave" || tab === "classes" ? "Reason" : "Submitted"}</th>
                  <th className={th}>Status</th>
                  <th className={`${th} text-right`}>Open</th>
                </tr>
              </thead>
              <tbody>
                {d.items.map((i) => (
                  <tr key={i.id}>
                    <td className={td}>
                      <Person name={i.name} sub={tab === "enrolment" || tab === "competitions" ? i.grade : tab === "leave" || tab === "teaching" || tab === "classes" ? i.detail : i.code} />
                    </td>
                    <td className={`${td} text-ink-soft`}>
                      {i.requestKind ? (
                        <>
                          {classWhen(i)}
                          <span className="block text-[12px] text-muted">{classWord(i.requestKind)}</span>
                        </>
                      ) : tab === "leave" ? (
                        <>
                          {i.fromDate === i.toDate ? i.fromDate : `${i.fromDate} → ${i.toDate}`}
                          <span className="block text-[12px] text-muted">
                            {i.days} day{i.days === 1 ? "" : "s"}
                            {i.kind === "STAFF" ? " · staff" : ""}
                          </span>
                        </>
                      ) : tab === "teaching" ? (
                        <TeachingChanges changes={i.changes ?? []} decided={i.status !== "PENDING"} />
                      ) : tab === "competitions" ? (
                        <>
                          {i.detail}
                          {i.events && i.events.length > 0 && <span className="block text-[12px] text-muted">{i.events.join(", ")}</span>}
                          <span className="block text-[12px] text-muted">
                            {money(i.total ?? 0)}
                            {i.transport ? " · with transport" : ""}
                          </span>
                        </>
                      ) : (
                        i.detail
                      )}
                    </td>
                    <td className={`${td} max-w-[280px] text-ink-soft`}>{tab === "leave" || tab === "classes" ? <span className="line-clamp-2">{i.reason}</span> : when(i.submittedAt)}</td>
                    <td className={td}>{statusPill(i.status)}</td>
                    <td className={`${td} text-right`}>
                      {tab === "leave" || tab === "teaching" || tab === "classes" || tab === "competitions" ? (
                        i.status === "PENDING" ? (
                          tab === "leave" ? (i.requestKind ? <Link href={`/admin/approvals/class-day/${i.id}`} className={btn.darkSm}>View</Link> : <LeaveActions id={i.id} />) : tab === "classes" ? <Link href={`/admin/approvals/class-day/${i.id}`} className={btn.darkSm}>View</Link> : tab === "competitions" ? <CompetitionActions id={i.id} /> : <TeachingActions id={i.id} />
                        ) : (
                          <span className="text-[12px] text-muted">{i.decisionNote ?? "—"}</span>
                        )
                      ) : (
                        <Link href={reviewHref(i)} className={i.status === "PENDING" || i.status === "INFO_REQUESTED" ? btn.darkSm : btn.whiteSm}>
                          {i.status === "PENDING" || i.status === "INFO_REQUESTED" ? "Review" : "View"}
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </Card>
    </>
  );
}
