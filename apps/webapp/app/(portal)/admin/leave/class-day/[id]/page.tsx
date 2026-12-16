import { clockLabel } from "@dd/shared/domain";
import type { Metadata } from "next";
import Link from "next/link";
import { Card, btn, Pill } from "@/components/ui/kit";
import { api } from "@/lib/api";
import { requireAdmin } from "@/lib/portal";
import { CancelChoice } from "../../../approvals/CancelChoice";
import { ClassDayActions } from "../../../approvals/ClassDayActions";

export const metadata: Metadata = { title: "Class request" };

type Detail = {
  id: string;
  kind: "POSTPONE" | "PREPONE" | "CANCEL";
  status: string;
  resolution: "HOLIDAY" | "COVERED" | null;
  decisionNote: string | null;
  reason: string;
  staffName: string;
  label: string;
  slotId: string;
  date: string;
  newDate: string | null;
  newStart: string | null;
  newEnd: string | null;
  startTime: string;
  endTime: string;
  /** Set when something is already decided for this class on this date (a cover, or another approved change). */
  allocated: string | null;
};

/** "Mon, 18 Dec 2026", from a YYYY-MM-DD date. */
const dayLabel = (d: string) => new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

const Row = ({ label, value }: { label: string; value: string }) => (
  <div className="grid gap-1 sm:grid-cols-[110px_minmax(0,1fr)]">
    <dt className="text-[12.5px] text-muted">{label}</dt>
    <dd className="min-w-0 text-[14px] text-ink">{value}</dd>
  </div>
);

/** One class request: what is asked (the class and its date or move), and the admin's choice. */
export default async function ClassRequestPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin("/admin/leave");
  const { id } = await params;
  const d = await api<Detail>(`/v1/class-days/${id}`);
  const pending = d.status === "PENDING";
  const title = d.kind === "CANCEL" ? "Cancel class" : d.kind === "PREPONE" ? "Prepone class" : "Postpone class";
  const outcome =
    d.resolution === "COVERED"
      ? "Covered by an alternative tutor. The class goes ahead."
      : d.resolution === "HOLIDAY"
        ? "Cancelled. It is a holiday for that class on that date."
        : null;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <h1 className="flex flex-wrap items-baseline gap-x-3 text-[clamp(1.4rem,2.2vw,1.65rem)] font-normal">
          {title} <span className="text-[12.5px] text-muted">Leave requests</span>
        </h1>
        <Link href="/admin/leave" className={btn.white}>
          ← Back to leave
        </Link>
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card title="Request">
          <dl className="grid gap-3">
            <Row label="Teacher" value={d.staffName} />
            <Row label="Class" value={d.label} />
            <Row label="Reason" value={d.reason} />
          </dl>
        </Card>

        <Card title={d.kind === "CANCEL" ? "Class day" : "Moved from → to"}>
          {d.kind === "CANCEL" ? (
            <dl className="grid gap-3">
              <Row label="Date" value={dayLabel(d.date)} />
              <Row label="Time" value={`${clockLabel(d.startTime)} – ${clockLabel(d.endTime)}`} />
            </dl>
          ) : (
            <dl className="grid gap-3">
              <Row label="From" value={`${dayLabel(d.date)}, ${clockLabel(d.startTime)} – ${clockLabel(d.endTime)}`} />
              <Row label="To" value={d.newDate ? `${dayLabel(d.newDate)}, ${clockLabel(d.newStart ?? "")} – ${clockLabel(d.newEnd ?? "")}` : "—"} />
            </dl>
          )}
        </Card>
      </div>

      <Card className="mt-3" title="Decision">
        {pending && d.allocated ? (
          <div className="flex flex-wrap items-center gap-3">
            <Pill tone="sun">Already allocated</Pill>
            <p className="text-[14px] text-ink-soft">{d.allocated}</p>
          </div>
        ) : pending ? (
          d.kind === "CANCEL" ? (
            <CancelChoice id={d.id} date={d.date} slotId={d.slotId} />
          ) : (
            <ClassDayActions id={d.id} />
          )
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <Pill tone={d.status === "APPROVED" ? "green" : "red"}>{d.status === "APPROVED" ? "Approved" : "Rejected"}</Pill>
            <p className="text-[14px] text-ink-soft">{outcome ?? d.decisionNote ?? ""}</p>
          </div>
        )}
      </Card>
    </>
  );
}
