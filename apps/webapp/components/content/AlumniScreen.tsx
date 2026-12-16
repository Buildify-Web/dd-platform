import { IUser } from "@/components/portal/icons";
import { Card, Empty } from "@/components/ui/kit";
import { api } from "@/lib/api";
import { AlumnusCard, AlumnusNewButton, type AlumnusRow } from "./AlumniAdmin";

/** The website's "Where our students are now" cards, as an admin list. Only the website changes. */
export async function AlumniScreen() {
  const { rows } = await api<{ rows: AlumnusRow[] }>("/v1/content/website-alumni");
  return (
    <>
      <div className="mb-3 flex justify-end">
        <AlumnusNewButton />
      </div>
      {rows.length === 0 ? (
        <Card>
          <Empty title="No former students yet" icon={<IUser className="size-5" />}>
            Add the former students shown on the website&rsquo;s Alumni page.
          </Empty>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {rows.map((a) => (
            <AlumnusCard key={a.id} a={a} />
          ))}
        </div>
      )}
    </>
  );
}
