import { galleryAlbumLabel, GALLERY_ALBUMS } from "@dd/shared/domain";
import Link from "next/link";
import { IArrowRight, IGlobe, IImage, ITrophy } from "@/components/portal/icons";

import { btn, Card, cx, Empty, PageHeader, Pill, PillTabs } from "@/components/ui/kit";
import { api, param, qs, type SearchParams } from "@/lib/api";
import { WebsiteClient, type GalleryItem } from "./WebsiteClient";
import { FoundationCourses } from "./FoundationCourses";
import { TutorsScreen } from "./TutorsScreen";
import { AchievementsScreen } from "./AchievementsScreen";
import { AlumniScreen } from "./AlumniScreen";
import { FeedbackScreen } from "./FeedbackScreen";
import { GalleryTestScreen } from "./GalleryTestScreen";

type Overview = { gallery: number; achievements: number; testimonials: number; enquiries: number };
type Gallery = { homepageSlots: number; rows: GalleryItem[] };
type Testimonial = { id: string; author: string; role: string | null; quote: string; rating: number; published: boolean };
type Enquiry = { id: string; name: string; mobile: string; email: string | null; grade: string | null; interests: string[]; message: string; createdAt: string; status: string };

const TABS = [
  { key: "gallery", label: "Gallery", sub: "Photos on the site" },
  { key: "enquiries", label: "Enquiries", sub: "From the contact form" },
] as const;

/** The website sections the admin manages, in the order they are shown on the hub. */
const SECTIONS = [
  { label: "Courses", sub: "Subjects and fees for each grade", href: "/admin/website?tab=courses" },
  { label: "Tutors", sub: "Teachers shown on the Tutors page", href: "/admin/website?tab=tutors" },
  { label: "Achievements", sub: "Student wins on the Achievements page", href: "/admin/website?tab=achievements" },
  { label: "Gallery", sub: "Photos on the Gallery page", href: "/admin/website?tab=gallery-test" },
  { label: "Alumni", sub: "Where our students are now", href: "/admin/website?tab=alumni" },
  { label: "Review", sub: "Parent and student reviews", href: "/admin/website?tab=review" },
] as const;

const VIEW_WEBSITE = (
  <a href={process.env.WEBSITE_URL || "http://localhost:3000"} target="_blank" rel="noopener noreferrer" className={btn.white}>
    <IGlobe className="size-4" />
    View website ↗
  </a>
);

/** The Website content hub: one card per section. Each card opens that section's screen. */
function WebsiteHub() {
  return (
    <>
      <PageHeader title="Website content" crumb="System / Website content" actions={VIEW_WEBSITE} />
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {SECTIONS.map((s) => (
          <Link key={s.label} href={s.href} className="lift group flex items-center justify-between gap-4 rounded-[18px] border border-line bg-white p-5 sm:p-6">
            <span className="min-w-0">
              <span className="block text-[17px] font-semibold text-ink">{s.label}</span>
              <span className="mt-1 block text-[13px] text-muted">{s.sub}</span>
            </span>
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-frame text-ink transition-transform group-hover:translate-x-1">
              <IArrowRight className="size-4" />
            </span>
          </Link>
        ))}
      </div>
    </>
  );
}

/** Design: "Website content" (System / Website content). */
export async function WebsiteView({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const requested = param(sp.tab);
  if (!requested) return <WebsiteHub />;
  if (requested === "gallery-test")
    return (
      <>
        <PageHeader
          title="Website content"
          crumb="System / Website content"
          actions={
            <>
              <Link href="/admin/website" className={btn.white}>
                ← All sections
              </Link>
              {VIEW_WEBSITE}
            </>
          }
        />
        <GalleryTestScreen album={param(sp.album)} />
      </>
    );
  if (requested === "review")
    return (
      <>
        <PageHeader
          title="Website content"
          crumb="System / Website content"
          actions={
            <>
              <Link href="/admin/website" className={btn.white}>
                ← All sections
              </Link>
              {VIEW_WEBSITE}
            </>
          }
        />
        <FeedbackScreen />
      </>
    );
  if (requested === "alumni")
    return (
      <>
        <PageHeader
          title="Website content"
          crumb="System / Website content"
          actions={
            <>
              <Link href="/admin/website" className={btn.white}>
                ← All sections
              </Link>
              {VIEW_WEBSITE}
            </>
          }
        />
        <AlumniScreen />
      </>
    );
  if (requested === "achievements")
    return (
      <>
        <PageHeader
          title="Website content"
          crumb="System / Website content"
          actions={
            <>
              <Link href="/admin/website" className={btn.white}>
                ← All sections
              </Link>
              {VIEW_WEBSITE}
            </>
          }
        />
        <AchievementsScreen />
      </>
    );
  if (requested === "tutors")
    return (
      <>
        <PageHeader
          title="Website content"
          crumb="System / Website content"
          actions={
            <>
              <Link href="/admin/website" className={btn.white}>
                ← All sections
              </Link>
              {VIEW_WEBSITE}
            </>
          }
        />
        <TutorsScreen />
      </>
    );
  if (requested === "courses")
    return (
      <>
        <PageHeader
          title="Website content"
          crumb="System / Website content"
          actions={
            <>
              <Link href="/admin/website" className={btn.white}>
                ← All sections
              </Link>
              {VIEW_WEBSITE}
            </>
          }
        />
        <FoundationCourses />
      </>
    );
  const tab = (requested === "alumni" ? "alumni" : (TABS.find((t) => t.key === requested)?.key ?? "gallery")) as "alumni" | (typeof TABS)[number]["key"];
  const album = param(sp.album);
  const view = param(sp.view) === "archived" ? "archived" : "open";
  const [o] = await Promise.all([api<Overview>("/v1/content/overview")]);
  const base = "/admin/website";
  return (
    <>
      <PageHeader
        title="Website content"
        crumb="System / Website content"
        actions={
          <>
            <Link href={base} className={btn.white}>
              ← All sections
            </Link>
            {VIEW_WEBSITE}
          </>
        }
      />
      <div className="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {TABS.map((t) => (
          <Link key={t.key} href={`${base}?tab=${t.key}`} aria-current={tab === t.key ? "page" : undefined} className={cx("lift flex items-center justify-between rounded-[18px] px-4 py-3.5", tab === t.key ? "bg-ink text-white" : "border border-line bg-white")}>
            <span>
              <span className="block text-[14.5px]">{t.label}</span>
              <span className={cx("block text-[12px]", tab === t.key ? "text-white/70" : "text-muted")}>{t.sub}</span>
            </span>
            <span className={cx("text-[20px] font-semibold tabular-nums", tab === t.key ? "text-sun" : "")}>
              {t.key === "gallery" ? o.gallery : o.enquiries}
            </span>
          </Link>
        ))}
      </div>

      {tab === "gallery" && (
        <>
          {/* Toolbar sits on the same edges as the photo grid below it: tabs left, upload right. */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 max-w-full">
              <PillTabs active={album || "all"} tabs={[{ key: "all", label: "All", href: `${base}?tab=gallery` }, ...GALLERY_ALBUMS.map((a) => ({ key: a, label: galleryAlbumLabel[a], href: `${base}?tab=gallery&album=${a}` }))]} />
            </div>
            <div className="shrink-0">
              <Link href={base} className={btn.white}>
                ← All sections
              </Link>
              <WebsiteClient mode="upload" />
            </div>
          </div>
          <GalleryGrid album={album} />
        </>
      )}
      {tab === "enquiries" && <Enquiries view={view} />}
    </>
  );
}

async function GalleryGrid({ album }: { album: string }) {
  const g = await api<Gallery>(`/v1/content/gallery${qs({ album })}`);
  if (!g.rows.length)
    return (
      <Card>
        <Empty title="No photos yet" icon={<IImage className="size-5" />}>
          Upload photos. The first {g.homepageSlots} show on the homepage in this order.
        </Empty>
      </Card>
    );
  return (
    <>
      <p className="mb-3 text-[12.5px] text-muted">Drag to reorder · first {g.homepageSlots} show on the homepage</p>
      <WebsiteClient mode="gallery" items={g.rows} slots={g.homepageSlots} />
    </>
  );
}

/** Open enquiries (new and read) or the archived ones. Archived enquiries are kept until restored or deleted. */
async function Enquiries({ view }: { view: "open" | "archived" }) {
  const { rows } = await api<{ rows: Enquiry[] }>(`/v1/content/enquiries?status=${view === "archived" ? "ARCHIVED" : "ALL"}`);
  const switcher = (
    <div className="mb-3">
      <PillTabs
        active={view}
        tabs={[
          { key: "open", label: "Open", href: "/admin/website?tab=enquiries" },
          { key: "archived", label: "Archived", href: "/admin/website?tab=enquiries&view=archived" },
        ]}
      />
    </div>
  );
  if (!rows.length)
    return (
      <>
        {switcher}
        <Card>
          <Empty title={view === "archived" ? "No archived enquiries" : "No enquiries"}>
            {view === "archived" ? "Archived enquiries wait here until you restore or delete them." : "Messages from the website contact form appear here."}
          </Empty>
        </Card>
      </>
    );
  return (
    <>
      {switcher}
    <ul className="grid gap-2.5">
      {rows.map((e) => (
        <li key={e.id} className={cx("rounded-[18px] border bg-white p-4", e.status === "NEW" ? "border-sun" : "border-line")}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="text-[15px] font-semibold">
              {e.name} <span className="font-normal text-muted">· {e.mobile}{e.email ? ` · ${e.email}` : ""}</span>
            </p>
            <span className="text-[12px] text-muted">{new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(e.createdAt))}</span>
          </div>
          <p className="mt-1 text-[12.5px] text-muted">
            {[e.grade, ...e.interests].filter(Boolean).join(" · ")}
          </p>
          <p className="mt-2 text-[14px]">{e.message}</p>
          <div className="mt-3 flex justify-end">
            <WebsiteClient mode="enquiry" item={{ id: e.id, status: e.status }} />
          </div>
        </li>
      ))}
    </ul>
    </>
  );
}

