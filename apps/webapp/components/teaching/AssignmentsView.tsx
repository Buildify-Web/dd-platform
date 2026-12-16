import { IClipboard } from "@/components/portal/icons";
import { istDate } from "@dd/shared/domain";
import { Card, cx, Empty, Pager, PillTabs } from "@/components/ui/kit";
import { api, param, qs } from "@/lib/api";
import { classOptions, getMeta } from "@/lib/portal";
import { AssignmentRowActions, NewAssignment } from "./AssignmentsClient";

type Row = { id: string; title: string; classLabel: string; student: string | null; when: string; createdAt: string; fileId: string; fileType: "PDF" | "DOC" | "IMG"; opened: number; total: number; teacher: string };

const tile = { PDF: "bg-danger-tint text-danger-ink", DOC: "bg-info-tint text-info-ink", IMG: "bg-ok-tint text-brand-deep" };

/** Design: "Assignments" (Teaching · Grades 9–12). Admin sees every teacher's and can delete any. */
const PER_PAGE = 10;
const RANGES = [
  { key: "all", label: "All" },
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "week", label: "Last 7 days" },
] as const;
type RangeKey = (typeof RANGES)[number]["key"];
/** The IST calendar day a timestamp falls on (YYYY-MM-DD). */
const dayOf = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(iso));
const shiftDay = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export async function AssignmentsView({ portal, sp }: { portal: "admin" | "staff"; sp?: Record<string, string | string[] | undefined> }) {
  const [d, meta] = await Promise.all([api<{ rows: Row[] }>("/v1/assignments", portal), getMeta(portal)]);
  // Staff get a day filter and 10 per page. The admin list keeps showing everything.
  const paged = portal === "staff";
  const rangeParam = param(sp?.range) as RangeKey;
  const range: RangeKey = RANGES.some((r) => r.key === rangeParam) ? rangeParam : "all";
  const today = istDate();
  const yesterday = shiftDay(today, -1);
  const weekStart = shiftDay(today, -6);
  const matches = (iso: string) => {
    const day = dayOf(iso);
    if (range === "today") return day === today;
    if (range === "yesterday") return day === yesterday;
    if (range === "week") return day >= weekStart && day <= today;
    return true;
  };
  const filtered = paged ? d.rows.filter((r) => matches(r.createdAt)) : d.rows;
  const pages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const page = Math.min(Math.max(1, Number(param(sp?.page)) || 1), pages);
  const shown = paged ? filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE) : filtered;
  const rangeHref = (key: string) => `/staff/assignments${qs({ range: key === "all" ? "" : key })}`;
  // Assignments exist only for Grades 9–12 (client scope). Admin sees every class; staff see their own.
  const classes = classOptions(meta, portal, 9);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <h1 className="flex flex-wrap items-baseline gap-x-3 text-[clamp(1.4rem,2.2vw,1.65rem)] font-normal">
          Assignments <span className="text-[12.5px] text-muted">{portal === "admin" ? "Academics / Assignments" : "Teaching · Grades 9–12"}</span>
        </h1>
        <p className="text-[12.5px] text-muted">Students email their answers to the teacher.</p>
      </div>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <NewAssignment classes={classes} />
        <section className="min-w-0">
          <div className="mb-2 flex items-center justify-between px-1">
            <h2 className="text-[15.5px]">Shared</h2>
            <span className="text-[12.5px] text-muted">
              {filtered.length} assignment{filtered.length === 1 ? "" : "s"}
            </span>
          </div>
          {paged && (
            <div className="mb-3 px-1">
              <PillTabs active={range} tabs={RANGES.map((r) => ({ key: r.key, label: r.label, href: rangeHref(r.key) }))} />
            </div>
          )}
          {shown.length === 0 ? (
            <Card>
              <Empty title="Nothing shared yet" icon={<IClipboard className="size-5" />}>
                Upload a worksheet and share it with a class. Students and parents get a link.
              </Empty>
            </Card>
          ) : (
            <ul className="grid gap-2.5">
              {shown.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-[18px] border border-line bg-white p-3 sm:flex-nowrap sm:p-3.5">
                  <span className={cx("grid h-12 w-11 shrink-0 place-items-end justify-center rounded-lg pb-1.5 text-[10px] font-bold tracking-wide", tile[r.fileType])}>{r.fileType}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14.5px] font-semibold">{r.title}</span>
                    <span className="block truncate text-[12px] text-muted">
                      {r.classLabel}
                      {r.student ? ` · ${r.student}` : ""} · {r.when}
                      {portal === "admin" ? ` · ${r.teacher}` : ""}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block text-[14px] font-semibold tabular-nums">
                      {r.opened} / {r.total}
                    </span>
                    <span className="block text-[11.5px] text-muted">opened</span>
                  </span>
                  <AssignmentRowActions id={r.id} fileId={r.fileId} title={r.title} admin={portal === "admin"} />
                </li>
              ))}
            </ul>
          )}
          {paged && filtered.length > PER_PAGE && (
            <div className="mt-4 flex justify-end">
              <Pager page={page} pageSize={PER_PAGE} total={filtered.length} href={(p) => `/staff/assignments${qs({ range: range === "all" ? "" : range, page: p === 1 ? "" : p })}`} />
            </div>
          )}
        </section>
      </div>
    </>
  );
}
