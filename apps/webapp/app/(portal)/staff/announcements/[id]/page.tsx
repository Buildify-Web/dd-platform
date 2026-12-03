import type { Metadata } from "next";
import Link from "next/link";
import { btn, Card, PageHeader } from "@/components/ui/kit";
import { api } from "@/lib/api";
import { requireStaff } from "@/lib/portal";

export const metadata: Metadata = { title: "Announcement" };

type Received = {
  title: string;
  message: string;
  sentAt: string | null;
  sender: string;
  file: { id: string; name: string; mimeType: string } | null;
};

const when = (iso: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(iso));

/** An announcement the admin sent to staff: its message and any attached file or image. */
export default async function StaffAnnouncementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireStaff(`/staff/announcements/${id}`);
  const a = await api<Received>(`/v1/announcements/received/${id}`, "staff");
  const isImage = a.file?.mimeType.startsWith("image/") ?? false;
  return (
    <>
      <PageHeader title={a.title} crumb="Notifications / Announcement" actions={<Link href="/staff/notifications" className={btn.white}>Back</Link>} />
      <Card>
        <p className="text-[12.5px] text-muted">
          From {a.sender}
          {a.sentAt ? ` · ${when(a.sentAt)}` : ""}
        </p>
        <p className="mt-4 whitespace-pre-wrap text-[15px] leading-relaxed text-ink">{a.message}</p>
        {a.file &&
          (isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/files/${a.file.id}`} alt={a.file.name} className="mt-5 max-h-[480px] w-full rounded-xl bg-frame object-contain" />
          ) : (
            <a href={`/api/files/${a.file.id}`} target="_blank" rel="noopener noreferrer" className="mt-5 inline-block text-[14px] text-brand hover:underline">
              Open attachment: {a.file.name}
            </a>
          ))}
      </Card>
    </>
  );
}
