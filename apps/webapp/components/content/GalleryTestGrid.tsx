"use client";

import { useCallback, useEffect, useRef, useState, type SVGProps } from "react";
import { deleteWebsiteGalleryItem, saveWebsiteGalleryItem, uploadWebsitePhoto } from "@/lib/actions";
import { ActionButton, Dialog, Field, Toggle, useAction } from "@/components/ui/client";
import { btn, cx, inputCls } from "@/components/ui/kit";
import { PhotoDropzone } from "./PhotoDropzone";

export type GalleryRow = { id: string; caption: string; album: string; photoId: string; width: number; height: number; published: boolean; featured: boolean };

/** The albums on the website gallery, with the same names. */
export const WEBSITE_ALBUMS = ["Classroom", "Competitions", "Events", "Celebrations", "Our Team"] as const;
const PAGE = 12;

type P = SVGProps<SVGSVGElement>;
const iconBase = (p: P) => ({ xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, ...p });
const ArrowLeft = (p: P) => (
  <svg {...iconBase(p)}>
    <path d="M19 12H5M11 6l-6 6 6 6" />
  </svg>
);
const ArrowRight = (p: P) => (
  <svg {...iconBase(p)}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);
const Plus = (p: P) => (
  <svg {...iconBase(p)}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);
const Expand = (p: P) => (
  <svg {...iconBase(p)}>
    <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />
  </svg>
);
const Close = (p: P) => (
  <svg {...iconBase(p)}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

/** The website's gallery, for the admin: album tabs, 4:3 tiles, "Load more", and the full-size viewer. Plus Add, Edit and Remove. */
export function GalleryTestGrid({ items, album }: { items: GalleryRow[]; album: string }) {
  const [adding, setAdding] = useState(false);
  const [visible, setVisible] = useState(PAGE);
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const shown = album ? items.filter((i) => i.album === album) : items;
  const featuredCount = items.filter((i) => i.featured).length;
  // Featured photos are numbered 1 to 10 in the order they are listed.
  const featuredNumber = new Map(items.filter((i) => i.featured).map((i, n) => [i.id, n + 1]));
  const counts = (a: string) => (a === "" ? items.length : items.filter((i) => i.album === a).length);
  const tabs = [{ key: "", label: "All" }, ...WEBSITE_ALBUMS.map((a) => ({ key: a, label: a }))].filter((t) => t.key === "" || counts(t.key) > 0);
  const page = shown.slice(0, visible);
  const open = openIndex === null ? null : (shown[openIndex] ?? null);

  const step = useCallback((dir: 1 | -1) => setOpenIndex((i) => (i === null ? i : (i + dir + shown.length) % shown.length)), [shown.length]);

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <>
      <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="text-4xl leading-[1.08] font-normal tracking-[-0.02em] text-ink md:text-[2.75rem]">Browse the albums</h2>
          <p className="mt-3 text-sm text-muted">
            {shown.length} {shown.length === 1 ? "photo" : "photos"}
            {album ? ` in ${album}` : ""}
          </p>
          <p className="mt-1 text-sm text-muted">Featured: {featuredCount} of 10 (they show first on the website)</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div role="tablist" aria-label="Albums" className="no-scrollbar flex w-fit max-w-full gap-1 overflow-x-auto rounded-full bg-mist p-1">
            {tabs.map((t) => (
              <a
                key={t.key || "all"}
                role="tab"
                aria-selected={album === t.key}
                href={t.key ? `/admin/website?tab=gallery-test&album=${encodeURIComponent(t.key)}` : "/admin/website?tab=gallery-test"}
                className={cx("inline-flex items-center whitespace-nowrap rounded-full px-5 py-2.5 text-[0.8rem] text-ink transition-colors", album === t.key ? "bg-sun font-medium" : "hover:bg-white")}
              >
                {t.label}
              </a>
            ))}
          </div>
          <button type="button" className={btn.dark} onClick={() => setAdding(true)}>
            Add photo
          </button>
        </div>
      </div>

      {/* Uniform grid: every tile is 4:3. Photos close to 4:3 fill the tile; very tall or wide ones are shown whole on a blurred copy. */}
      <ul className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {page.map((it, i) => (
          <GalleryTile key={it.id} item={it} onView={() => setOpenIndex(i)} featuredFull={featuredCount >= 10} featuredNo={featuredNumber.get(it.id)} />
        ))}
      </ul>

      {page.length === 0 ? <p className="py-10 text-center text-sm text-muted">No photos in this album yet.</p> : null}

      {visible < shown.length ? (
        <div className="mt-10 flex justify-center">
          <button
            type="button"
            onClick={() => setVisible((v) => v + PAGE)}
            className="group inline-flex items-center gap-6 rounded-full bg-ink py-1.5 pl-6 pr-1.5 text-sm text-white hover:bg-brand"
          >
            Load more photos
            <span className="grid size-8 place-items-center rounded-full bg-white text-ink transition-transform duration-300 group-hover:rotate-90">
              <Plus className="size-4" />
            </span>
          </button>
        </div>
      ) : null}

      <dialog
        ref={dialogRef}
        onClose={() => setOpenIndex(null)}
        onClick={(e) => e.target === e.currentTarget && setOpenIndex(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") step(1);
          if (e.key === "ArrowLeft") step(-1);
        }}
        className="m-auto w-[min(94vw,1100px)] max-w-none rounded-[1.25rem] bg-white p-0 backdrop:bg-ink/80 backdrop:backdrop-blur-sm"
        aria-label={open?.caption ?? "Photo"}
      >
        {open && openIndex !== null ? (
          <div className="p-2">
            <div className="relative grid place-items-center overflow-hidden rounded-[1rem] bg-ink">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img key={open.id} src={`/api/website-photos/${open.photoId}`} alt={open.caption} className="h-auto max-h-[75vh] w-auto max-w-full object-contain" />
              {shown.length > 1 ? (
                <>
                  <button type="button" onClick={() => step(-1)} aria-label="Previous photo" className="absolute top-1/2 left-3 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink shadow transition-colors hover:bg-sun">
                    <ArrowLeft className="size-4" />
                  </button>
                  <button type="button" onClick={() => step(1)} aria-label="Next photo" className="absolute top-1/2 right-3 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink shadow transition-colors hover:bg-sun">
                    <ArrowRight className="size-4" />
                  </button>
                </>
              ) : null}
            </div>
            <div className="flex items-center justify-between gap-4 px-3 py-4">
              <div className="min-w-0">
                <p className="truncate text-base text-ink">{open.caption}</p>
                <p className="text-xs text-muted">
                  {open.album} · {openIndex + 1} of {shown.length}
                </p>
              </div>
              <button type="button" onClick={() => setOpenIndex(null)} aria-label="Close" className="grid size-10 shrink-0 place-items-center rounded-full bg-mist text-ink hover:bg-sun">
                <Close className="size-4" />
              </button>
            </div>
          </div>
        ) : null}
      </dialog>

      {adding && <GalleryDialog onClose={() => setAdding(false)} />}
    </>
  );
}

function GalleryTile({ item, onView, featuredFull, featuredNo }: { item: GalleryRow; onView: () => void; featuredFull: boolean; featuredNo?: number }) {
  const [editing, setEditing] = useState(false);
  const ratio = item.width / item.height;
  const fill = ratio >= 1.2 && ratio <= 1.6;
  const src = `/api/website-photos/${item.photoId}`;
  return (
    <li className="min-w-0">
      <figure className="lift h-full rounded-[1.25rem] bg-frame p-1.5">
        <button
          type="button"
          onClick={onView}
          aria-label={`View photo: ${item.caption}`}
          className="group relative block aspect-[4/3] w-full overflow-hidden rounded-[1rem] bg-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          {!fill && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt="" className="absolute inset-0 size-full scale-110 object-cover opacity-60 blur-xl" />
          )}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={item.caption}
            className={cx("absolute inset-0 size-full transition-transform duration-500 ease-out group-hover:scale-[1.03]", fill ? "object-cover" : "object-contain drop-shadow-[0_8px_24px_rgba(0,0,0,0.35)]")}
          />
          <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink/45 via-transparent to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
          <span className="pointer-events-none absolute top-3 right-3 grid size-9 place-items-center rounded-full bg-white/95 text-ink opacity-0 shadow-sm transition-all duration-300 group-hover:opacity-100 group-focus-visible:opacity-100">
            <Expand className="size-3.5" />
          </span>
          {featuredNo !== undefined && (
            <span className="absolute top-3 left-3 grid size-8 place-items-center rounded-full bg-sun text-sm font-semibold text-ink shadow-sm">{featuredNo}</span>
          )}
          {!item.published && <span className="absolute bottom-3 left-3 rounded-full bg-white px-3 py-1 text-[0.7rem] text-ink">Hidden</span>}
        </button>
        <figcaption className="flex items-center justify-between gap-3 px-3 pt-3 pb-2.5">
          <p className="min-w-0 truncate text-[0.9rem] text-ink" title={item.caption}>
            {item.caption}
          </p>
          <span className="shrink-0 rounded-full bg-white px-3 py-1 text-[0.7rem] text-muted">{item.album}</span>
        </figcaption>
        <div className="flex items-center justify-end gap-2 px-3 pb-2">
          <ActionButton
            className={btn.whiteSm}
            disabled={!item.featured && featuredFull}
            action={() => saveWebsiteGalleryItem(item.id, { featured: !item.featured })}
            success={item.featured ? "Removed from featured." : "Featured on the website."}
          >
            {item.featured ? "Featured" : "Feature"}
          </ActionButton>
          <button type="button" className={btn.whiteSm} onClick={() => setEditing(true)}>
            Edit
          </button>
          <ActionButton
            className={btn.whiteSm}
            action={() => deleteWebsiteGalleryItem(item.id)}
            success="Photo removed from the gallery."
            confirm={{ title: "Remove this photo?", body: "It's removed from the website gallery. Nothing else changes.", confirmLabel: "Remove", danger: true }}
          >
            Remove
          </ActionButton>
        </div>
      </figure>
      {editing && <GalleryDialog item={item} onClose={() => setEditing(false)} />}
    </li>
  );
}

function GalleryDialog({ item, onClose }: { item?: GalleryRow; onClose: () => void }) {
  const [caption, setCaption] = useState(item?.caption ?? "");
  const [album, setAlbum] = useState<string>(item?.album ?? WEBSITE_ALBUMS[0]);
  const [photo, setPhoto] = useState<{ id: string; width: number; height: number } | null>(null);
  const [photoName, setPhotoName] = useState<string | null>(null);
  const [published, setPublished] = useState(item?.published ?? true);
  const [photoError, setPhotoError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, run] = useAction();

  const pickPhoto = async (file: File) => {
    const dims = await createImageBitmap(file).then((b) => ({ width: b.width, height: b.height })).catch(() => null);
    if (!dims) return setPhotoError("That file isn't a picture we can read.");
    const fd = new FormData();
    fd.set("file", file);
    const r = await uploadWebsitePhoto(fd);
    if (r.ok) {
      setPhoto({ id: r.data.id, ...dims });
      setPhotoName(file.name);
      setPhotoError("");
    } else setPhotoError(r.error.message);
  };

  return (
    <Dialog open onClose={onClose} title={item ? "Edit gallery photo" : "Add a gallery photo"} wide>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const body: Record<string, unknown> = { caption: caption.trim(), album, published };
          if (photo) Object.assign(body, { photoId: photo.id, width: photo.width, height: photo.height });
          void run(() => saveWebsiteGalleryItem(item?.id ?? null, body), { success: item ? "Saved." : "Added to the gallery.", onOk: onClose, onError: (x) => setErrors(x.fields ?? {}) });
        }}
      >
        <p className="text-[12.5px] text-muted">These photos show on the website&rsquo;s Gallery page only.</p>
        <Field label="Caption" required error={errors.caption}>
          {(id) => <input id={id} value={caption} onChange={(e) => setCaption(e.target.value)} className={cx(inputCls)} />}
        </Field>
        <Field label="Album" required error={errors.album}>
          {(id) => (
            <select id={id} value={album} onChange={(e) => setAlbum(e.target.value)} className={cx(inputCls, "h-11")}>
              {WEBSITE_ALBUMS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          )}
        </Field>
        <div>
          <p className="mb-2 text-[12.5px] text-ink-soft">{item ? "Photo (choose one to replace it)" : "Photo"}</p>
          {photoName ? (
            <p className="mb-2 text-[12.5px] text-ink">Selected: <span className="font-medium">{photoName}</span></p>
          ) : null}
          <PhotoDropzone onPick={pickPhoto} error={photoError} />
        </div>
        <label className="flex items-center justify-between gap-3 text-[14px]">
          <span>
            Show on the website
            <span className="block text-[12px] text-muted">Hidden photos stay in this list but not on the site</span>
          </span>
          <Toggle checked={published} label="Show on the website" onChange={setPublished} />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" className={btn.white} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={btn.dark} disabled={pending || (!item && !photo)}>
            {pending && <span className="spinner" />}
            {item ? "Save" : "Add photo"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
