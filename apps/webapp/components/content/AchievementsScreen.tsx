import { ITrophy } from "@/components/portal/icons";
import { Card, Empty } from "@/components/ui/kit";
import { api } from "@/lib/api";
import { AchievementCard, AchievementNewButton, type AchievementRow } from "./AchievementAdmin";

/** The website's olympiad achievement cards, as an admin list: add, edit or remove. Only the website changes. */
export async function AchievementsScreen() {
  const { rows } = await api<{ rows: AchievementRow[] }>("/v1/content/website-achievements");
  return (
    <>
      <div className="mb-3 flex justify-end">
        <AchievementNewButton />
      </div>
      {rows.length === 0 ? (
        <Card>
          <Empty title="No achievements yet" icon={<ITrophy className="size-5" />}>
            Add the olympiad results shown on the website&rsquo;s Achievements page.
          </Empty>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((a) => (
            <AchievementCard key={a.id} a={a} />
          ))}
        </div>
      )}
    </>
  );
}
