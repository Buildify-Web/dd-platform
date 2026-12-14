import { clockLabel, istDate } from "@dd/shared/domain";
import type { Metadata } from "next";
import { RequestForm } from "@/components/requests/RequestForm";
import { DateFilter } from "@/components/ui/DateFilter";
import { Card, Empty, Pill } from "@/components/ui/kit";
import Link from "next/link";
import { api, param, type SearchParams } from "@/lib/api";
import { requireStaff } from "@/lib/portal";

export const metadata: Metadata = { title: "Requests" };

type MyTimetable = { today: number; slots: { id: string; day: number; startTime: string; endTime: string; title: string; gradeLabel: string }[] };
type ClassRequest = {
  id: string;
  kind: "POSTPONE" | "PREPONE" | "CANCEL";
  status: string;
  label: string;
  date: string;
  newDate: string | null;
  newStart: string | null;
  newEnd: string | null;
  reason: string;
  decisionNote: string | null;
  requestedAt: string;
};
type LeaveItem = { id: string; fromDate: string; toDate: string; reason: string; status: string; decisionNote: string | null };

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const kindWord = { POSTPONE: "Postpone", PREPONE: "Prepone", CANCEL: "Cancel class" } as const;
const statusPill = (s: string) =>
  s === "APPROVED" ? <Pill tone="green">Approved</Pill> : s === "REJECTED" ? <Pill tone="red">Rejected</Pill> : <Pill tone="sun">Waiting</Pill>;

/** Staff requests: leave, or postpone, prepone or cancel a class. The admin approves or rejects each one. */
export default async function StaffRequestsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireStaff("/staff/requests");
  const sp = await searchParams;
  const raw = param(sp.date) ?? "";
  const day = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : "";
  const [timetable, classes, leave] = await Promise.all([
    api<MyTimetable>("/v1/me/timetable"),
    api<{ items: ClassRequest[] }>("/v1/me/class-days"),
    api<{ items: LeaveItem[] }>("/v1/leave/mine"),
  ]);
  const slots = timetable.slots.map((s) => ({ id: s.id, label: `${s.title} · ${s.gradeLabel} · ${DAY[s.day]} ${clockLabel(s.startTime)} – ${clockLabel(s.endTime)}` }));
  const mine = [
    ...leave.items.map((l) => ({
      key: `leave-${l.id}`,
      title: "Leave",
      from: l.fromDate,
      to: l.toDate,
      detail: l.fromDate === l.toDate ? l.fromDate : `${l.fromDate} → ${l.toDate}`,
      reason: l.reason,
      status: l.status,
      note: l.decisionNote,
      at: "",
    })),
    ...classes.items.map((c) => ({
      key: `class-${c.id}`,
      title: kindWord[c.kind],
      from: c.date,
      to: c.newDate ?? c.date,
      detail: c.kind === "CANCEL" ? `${c.label} · ${c.date}` : `${c.label} · ${c.date} → ${c.newDate ?? ""} ${c.newStart ?? ""}–${c.newEnd ?? ""}`,
      reason: c.reason,
      status: c.status,
      note: c.decisionNote,
      at: c.requestedAt,
    })),
  ];
  // With a date chosen, show the requests that cover that day (a leave range, or a class's original or new date).
  const shown = day ? mine.filter((r) => r.from <= day && day <= r.to) : mine;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <h1 className="flex flex-wrap items-baseline gap-x-3 text-[clamp(1.4rem,2.2vw,1.65rem)] font-normal">
          Leave request <span className="text-[12.5px] text-muted">Requests</span>
        </h1>
      </div>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <RequestForm slots={slots} today={istDate()} />
        <Card
          title="My requests"
          action={
            <span className="flex flex-wrap items-center gap-3">
              <DateFilter id="my-requests-date" value={day} label="Date" />
              {day && (
                <Link href="/staff/requests" className="text-[12.5px] text-brand-deep hover:underline">
                  Show all
                </Link>
              )}
            </span>
          }
        >
          {shown.length === 0 ? (
            <Empty title={day ? "No requests on this date" : "No requests yet"}>Leave and class changes you send appear here with their status.</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {shown.map((r) => (
                <li key={r.key} className="grid gap-1 py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[14px] font-semibold">{r.title}</span>
                    {statusPill(r.status)}
                  </div>
                  <p className="text-[13px] text-ink-soft">{r.detail}</p>
                  <p className="text-[12.5px] text-muted">{r.reason}</p>
                  {r.note && <p className="text-[12.5px] text-ink-soft">Admin: {r.note}</p>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
