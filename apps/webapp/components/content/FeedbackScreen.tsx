import { IImage } from "@/components/portal/icons";
import { Card, Empty } from "@/components/ui/kit";
import { api } from "@/lib/api";
import { FeedbackCard, FeedbackNewButton, type FeedbackRow } from "./FeedbackAdmin";

/** "Hear it from our students": the student feedback videos on the website, as an admin list. */
export async function FeedbackScreen() {
  const { rows } = await api<{ rows: FeedbackRow[] }>("/v1/content/website-feedback");
  return (
    <>
      <div className="mb-3 flex justify-end">
        <FeedbackNewButton />
      </div>
      {rows.length === 0 ? (
        <Card>
          <Empty title="No student feedback yet" icon={<IImage className="size-5" />}>
            Add the student videos shown on the website&rsquo;s Alumni page.
          </Empty>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {rows.map((f) => (
            <FeedbackCard key={f.id} f={f} />
          ))}
        </div>
      )}
    </>
  );
}
