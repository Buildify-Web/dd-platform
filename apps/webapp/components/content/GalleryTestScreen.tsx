import { api } from "@/lib/api";
import { GalleryTestGrid, type GalleryRow } from "./GalleryTestGrid";

/** The "Gallery test" screen: the website's Gallery page, managed from the admin. Only the website changes. */
export async function GalleryTestScreen({ album }: { album: string }) {
  const { rows } = await api<{ rows: GalleryRow[] }>("/v1/content/website-gallery");
  return <GalleryTestGrid items={rows} album={album} />;
}
