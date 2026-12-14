import { IUser } from "@/components/portal/icons";
import { Card, Empty } from "@/components/ui/kit";
import { api } from "@/lib/api";
import { TutorCard, TutorNewButton, type TutorRow } from "./TutorAdmin";

/** The website's Tutors page, as an admin list: add, edit or remove tutors. Only the website changes. */
export async function TutorsScreen() {
  const { rows } = await api<{ rows: TutorRow[] }>("/v1/content/tutors");
  return (
    <>
      <div className="mb-3 flex justify-end">
        <TutorNewButton />
      </div>
      {rows.length === 0 ? (
        <Card>
          <Empty title="No tutors yet" icon={<IUser className="size-5" />}>
            Add the tutors shown on the website&rsquo;s Tutors page.
          </Empty>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {rows.map((t) => (
            <TutorCard key={t.id} t={t} />
          ))}
        </div>
      )}
    </>
  );
}
