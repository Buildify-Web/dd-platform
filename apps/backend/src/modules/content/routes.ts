import { Prisma } from "@dd/db";
import { GALLERY_ALBUMS, galleryAlbumLabel, mobileSchema } from "@dd/shared/domain";
import express, { Router } from "express";
import * as z from "zod";
import { dbDate, shortDate, ymd } from "../../lib/dates";
import { db } from "../../lib/db";
import { conflict, forbidden, notFound } from "../../lib/errors";
import { adminOnly } from "../../middleware/auth";
import { idParam, parseBody, parseQuery, zDate, zId } from "../../middleware/validate";
import { audit } from "../../services/audit";
import { removeFile, signFileToken } from "../../services/files";
import { deleteWebsitePhoto, saveWebsitePhoto, streamWebsitePhoto, WEBSITE_PHOTO_MAX_BYTES } from "../../services/website-photos";
import { deleteWebsiteVideo, saveWebsiteVideo, streamWebsiteVideo, WEBSITE_VIDEO_MAX_BYTES } from "../../services/website-video";
import { notifyAdmins } from "../../services/notify";

/**
 * /v1/content (admin): what the public website shows: gallery photos (first 8 in order are
 * on the homepage), achievements, testimonials, and enquiries from the contact form.
 * /v1/public/content: read-only feeds for the website (signed image links).
 * /enquiries + /v1/enquiries: website enquiry intake (X-Internal-Key required).
 */
export const contentRouter = Router();
contentRouter.use(adminOnly);

const HOMEPAGE_SLOTS = 8;

contentRouter.get("/overview", async (_req, res) => {
  const [gallery, achievements, testimonials, enquiries] = await Promise.all([
    db().galleryItem.count(),
    db().achievement.count(),
    db().testimonial.count(),
    db().enquiry.count({ where: { status: "NEW" } }),
  ]);
  res.json({ gallery, achievements, testimonials, enquiries });
});

// ── Gallery ──
contentRouter.get("/gallery", async (req, res) => {
  const { album } = parseQuery(z.object({ album: z.union([z.enum(GALLERY_ALBUMS), z.literal("")]).optional() }), req.query);
  const rows = await db().galleryItem.findMany({ where: album ? { album } : {}, orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }] });
  res.json({
    homepageSlots: HOMEPAGE_SLOTS,
    rows: rows.map((g) => ({ id: g.id, title: g.title, album: g.album, albumLabel: galleryAlbumLabel[g.album], takenOn: g.takenOn ? ymd(g.takenOn) : null, dateLabel: g.takenOn ? shortDate(g.takenOn) : null, fileId: g.fileId, onHomepage: g.onHomepage })),
  });
});

const galleryBody = z.object({ title: z.string().trim().min(1).max(100), album: z.enum(GALLERY_ALBUMS), takenOn: zDate.optional(), fileIds: z.array(zId).min(1).max(10) }).strict();

contentRouter.post("/gallery", async (req, res) => {
  const body = parseBody(galleryBody, req.body);
  const files = await db().storedFile.findMany({ where: { id: { in: body.fileIds }, purpose: "GALLERY" } });
  if (files.length !== body.fileIds.length) throw notFound("One of the photos");
  const first = await db().galleryItem.aggregate({ _min: { sortOrder: true } });
  let order = (first._min.sortOrder ?? 0) - body.fileIds.length;
  await db().galleryItem.createMany({
    data: body.fileIds.map((fileId, i) => ({ title: body.fileIds.length > 1 ? `${body.title} ${i + 1}` : body.title, album: body.album, takenOn: body.takenOn ? dbDate(body.takenOn) : null, fileId, sortOrder: order++ })),
  });
  await syncHomepage();
  await audit(req, { area: "CONTENT", action: "gallery.upload", summary: `uploaded ${body.fileIds.length} photo${body.fileIds.length > 1 ? "s" : ""} to ${galleryAlbumLabel[body.album]}`, entityType: "GalleryItem" });
  res.status(201).json({ ok: true });
});

contentRouter.patch("/gallery/:id", async (req, res) => {
  const id = idParam(req.params.id, "That photo");
  const body = parseBody(z.object({ title: z.string().trim().min(1).max(100), album: z.enum(GALLERY_ALBUMS), takenOn: zDate.nullable() }).partial().strict(), req.body);
  const g = await db().galleryItem.update({ where: { id }, data: { ...body, takenOn: body.takenOn === undefined ? undefined : body.takenOn ? dbDate(body.takenOn) : null } }).catch(() => null);
  if (!g) throw notFound("That photo");
  await audit(req, { area: "CONTENT", action: "gallery.update", summary: `updated the photo "${g.title}"`, entityType: "GalleryItem", entityId: id });
  res.json({ ok: true });
});

/** Drag to reorder: ids in display order. The first 8 show on the homepage. */
contentRouter.post("/gallery/reorder", async (req, res) => {
  const { ids } = parseBody(z.object({ ids: z.array(zId).min(1).max(1000) }).strict(), req.body);
  await db().$transaction(ids.map((id, i) => db().galleryItem.update({ where: { id }, data: { sortOrder: i } })));
  await syncHomepage();
  await audit(req, { area: "CONTENT", action: "gallery.reorder", summary: "reordered the gallery", entityType: "GalleryItem" });
  res.json({ ok: true });
});

contentRouter.delete("/gallery/:id", async (req, res) => {
  const g = await db().galleryItem.findUnique({ where: { id: idParam(req.params.id, "That photo") } });
  if (!g) throw notFound("That photo");
  await db().galleryItem.delete({ where: { id: g.id } });
  await removeFile(g.fileId);
  await syncHomepage();
  await audit(req, { area: "CONTENT", action: "gallery.delete", summary: `removed the photo "${g.title}"`, entityType: "GalleryItem", entityId: g.id });
  res.json({ ok: true });
});

async function syncHomepage() {
  const rows = await db().galleryItem.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }], select: { id: true } });
  const top = rows.slice(0, HOMEPAGE_SLOTS).map((r) => r.id);
  await db().$transaction([
    db().galleryItem.updateMany({ where: { id: { in: top } }, data: { onHomepage: true } }),
    db().galleryItem.updateMany({ where: { id: { notIn: top } }, data: { onHomepage: false } }),
  ]);
}

// ── Achievements ──
const achievementBody = z
  .object({ title: z.string().trim().min(1).max(120), studentName: z.string().trim().max(100).default(""), detail: z.string().trim().max(300).default(""), year: z.coerce.number().int().min(2000).max(2100).optional(), fileId: zId.optional(), published: z.boolean().default(true) })
  .strict();

contentRouter.get("/achievements", async (_req, res) => {
  const rows = await db().achievement.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }] });
  res.json({ rows });
});
contentRouter.post("/achievements", async (req, res) => {
  const body = parseBody(achievementBody, req.body);
  const a = await db().achievement.create({ data: { ...body, studentName: body.studentName || null, detail: body.detail || null } });
  await audit(req, { area: "CONTENT", action: "achievement.create", summary: `added the achievement "${a.title}"`, entityType: "Achievement", entityId: a.id });
  res.status(201).json({ id: a.id });
});
contentRouter.patch("/achievements/:id", async (req, res) => {
  const id = idParam(req.params.id, "That achievement");
  const body = parseBody(achievementBody.partial().strict(), req.body);
  const a = await db().achievement.update({ where: { id }, data: body }).catch(() => null);
  if (!a) throw notFound("That achievement");
  await audit(req, { area: "CONTENT", action: "achievement.update", summary: `updated the achievement "${a.title}"`, entityType: "Achievement", entityId: id });
  res.json({ ok: true });
});
contentRouter.delete("/achievements/:id", async (req, res) => {
  const a = await db().achievement.findUnique({ where: { id: idParam(req.params.id, "That achievement") } });
  if (!a) throw notFound("That achievement");
  await db().achievement.delete({ where: { id: a.id } });
  if (a.fileId) await removeFile(a.fileId);
  await audit(req, { area: "CONTENT", action: "achievement.delete", summary: `removed the achievement "${a.title}"`, entityType: "Achievement", entityId: a.id });
  res.json({ ok: true });
});

// ── Testimonials ──
const testimonialBody = z
  .object({ author: z.string().trim().min(1).max(100), role: z.string().trim().max(60).default(""), quote: z.string().trim().min(1).max(1000), rating: z.coerce.number().int().min(1).max(5).default(5), published: z.boolean().default(true) })
  .strict();

contentRouter.get("/testimonials", async (_req, res) => {
  res.json({ rows: await db().testimonial.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }] }) });
});
contentRouter.post("/testimonials", async (req, res) => {
  const body = parseBody(testimonialBody, req.body);
  const t = await db().testimonial.create({ data: { ...body, role: body.role || null } });
  await audit(req, { area: "CONTENT", action: "testimonial.create", summary: `added a testimonial from ${t.author}`, entityType: "Testimonial", entityId: t.id });
  res.status(201).json({ id: t.id });
});
contentRouter.patch("/testimonials/:id", async (req, res) => {
  const id = idParam(req.params.id, "That testimonial");
  const body = parseBody(testimonialBody.partial().strict(), req.body);
  const t = await db().testimonial.update({ where: { id }, data: body }).catch(() => null);
  if (!t) throw notFound("That testimonial");
  res.json({ ok: true });
});
contentRouter.delete("/testimonials/:id", async (req, res) => {
  const t = await db().testimonial.findUnique({ where: { id: idParam(req.params.id, "That testimonial") } });
  if (!t) throw notFound("That testimonial");
  await db().testimonial.delete({ where: { id: t.id } });
  await audit(req, { area: "CONTENT", action: "testimonial.delete", summary: `removed the testimonial from ${t.author}`, entityType: "Testimonial", entityId: t.id });
  res.json({ ok: true });
});

// ── Tutors (the website's Tutors page). Changes here affect the website only. ──
const personName = z
  .string()
  .trim()
  .min(1, { error: "Add a name." })
  .max(100)
  .regex(/^[\p{L}. ]+$/u, { error: "Use letters, dots and spaces only." });
const tutorBody = z
  .object({
    name: personName,
    headline: z.string().trim().min(1, { error: "Add a headline." }).max(200),
    tags: z.array(z.string().trim().min(1).max(40)).max(6).default([]),
    teaches: z
      .array(z.object({ group: z.string().trim().min(1).max(40), subjects: z.array(z.string().trim().min(1).max(60)).max(20) }))
      .max(6)
      .nullable()
      .default(null),
    path: z
      .array(
        z.object({
          kind: z.enum(["education", "research", "work"]),
          title: z.string().trim().min(1).max(120),
          place: z.string().trim().max(120).nullable().optional(),
          when: z.string().trim().max(40).nullable().optional(),
          note: z.string().trim().max(200).nullable().optional(),
        }),
      )
      .max(12)
      .default([]),
    photoId: z.string().uuid().nullable().optional(),
    published: z.boolean().default(true),
  })
  .strict();

contentRouter.get("/tutors", async (_req, res) => {
  res.json({ rows: await db().websiteTutor.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }) });
});
contentRouter.post("/tutors", async (req, res) => {
  const body = parseBody(tutorBody, req.body);
  const last = await db().websiteTutor.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  const t = await db().websiteTutor.create({
    data: { ...body, teaches: body.teaches ?? Prisma.DbNull, path: body.path, sortOrder: (last?.sortOrder ?? 0) + 1 },
  });
  await audit(req, { area: "CONTENT", action: "tutor.create", summary: `added the tutor ${t.name} to the website`, entityType: "WebsiteTutor", entityId: t.id });
  res.status(201).json({ id: t.id });
});
contentRouter.patch("/tutors/:id", async (req, res) => {
  const id = idParam(req.params.id, "That tutor");
  const body = parseBody(tutorBody.partial().strict(), req.body);
  const before = await db().websiteTutor.findUnique({ where: { id }, select: { photoId: true } });
  if (!before) throw notFound("That tutor");
  const t = await db().websiteTutor.update({
    where: { id },
    data: {
      ...body,
      teaches: body.teaches === undefined ? undefined : (body.teaches ?? Prisma.DbNull),
      photoId: body.photoId === undefined ? undefined : body.photoId,
    },
  });
  // A replaced photo is removed, so no orphan files are kept.
  if (body.photoId !== undefined && before.photoId && before.photoId !== body.photoId) await deleteWebsitePhoto(before.photoId);
  await audit(req, { area: "CONTENT", action: "tutor.update", summary: `updated the tutor ${t.name} on the website`, entityType: "WebsiteTutor", entityId: id });
  res.json({ ok: true });
});
contentRouter.delete("/tutors/:id", async (req, res) => {
  const id = idParam(req.params.id, "That tutor");
  const t = await db().websiteTutor.findUnique({ where: { id } });
  if (!t) throw notFound("That tutor");
  await db().websiteTutor.delete({ where: { id } });
  if (t.photoId) await deleteWebsitePhoto(t.photoId);
  await audit(req, { area: "CONTENT", action: "tutor.delete", summary: `removed the tutor ${t.name} from the website`, entityType: "WebsiteTutor", entityId: id });
  res.json({ ok: true });
});

// Website achievements (the olympiad cards on the Achievements page). Website-only.
const websiteAchievementBody = z
  .object({
    category: z.string().trim().min(1, { error: "Add the category." }).max(60),
    award: z.string().trim().min(1, { error: "Add the award." }).max(120),
    student: z.string().trim().min(1, { error: "Add the student or team." }).max(100),
    grade: z.string().trim().min(1, { error: "Choose the grade." }).max(20),
    year: z.number().int().min(2000).max(2100),
    photoId: z.string().uuid().nullable().optional(),
    published: z.boolean().default(true),
  })
  .strict();
contentRouter.get("/website-achievements", async (_req, res) => {
  res.json({ rows: await db().websiteAchievement.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }) });
});
contentRouter.post("/website-achievements", async (req, res) => {
  const body = parseBody(websiteAchievementBody, req.body);
  const last = await db().websiteAchievement.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  const a = await db().websiteAchievement.create({ data: { ...body, photoId: body.photoId ?? null, sortOrder: (last?.sortOrder ?? 0) + 1 } });
  await audit(req, { area: "CONTENT", action: "achievement.create", summary: `added the achievement ${a.award} (${a.student}) to the website`, entityType: "WebsiteAchievement", entityId: a.id });
  res.status(201).json({ id: a.id });
});
contentRouter.patch("/website-achievements/:id", async (req, res) => {
  const id = idParam(req.params.id, "That achievement");
  const body = parseBody(websiteAchievementBody.partial().strict(), req.body);
  const before = await db().websiteAchievement.findUnique({ where: { id }, select: { photoId: true } });
  if (!before) throw notFound("That achievement");
  const a = await db().websiteAchievement.update({ where: { id }, data: body });
  if (body.photoId !== undefined && before.photoId && before.photoId !== body.photoId) await deleteWebsitePhoto(before.photoId);
  await audit(req, { area: "CONTENT", action: "achievement.update", summary: `updated the achievement ${a.award} on the website`, entityType: "WebsiteAchievement", entityId: id });
  res.json({ ok: true });
});
contentRouter.delete("/website-achievements/:id", async (req, res) => {
  const id = idParam(req.params.id, "That achievement");
  const a = await db().websiteAchievement.findUnique({ where: { id } });
  if (!a) throw notFound("That achievement");
  await db().websiteAchievement.delete({ where: { id } });
  if (a.photoId) await deleteWebsitePhoto(a.photoId);
  await audit(req, { area: "CONTENT", action: "achievement.delete", summary: `removed the achievement ${a.award} from the website`, entityType: "WebsiteAchievement", entityId: id });
  res.json({ ok: true });
});

// Website alumni (the former students on the Alumni page). Website-only.
const websiteAlumnusBody = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, { error: "Add a name." })
      .max(100)
      .regex(/^[\p{L}. ]+$/u, { error: "Use letters, dots and spaces only." }),
    headline: z.string().trim().min(1, { error: "Add a headline." }).max(200),
    tags: z.array(z.string().trim().min(1).max(40)).max(6).default([]),
    path: z
      .array(
        z.object({
          kind: z.enum(["education", "research", "work"]),
          title: z.string().trim().min(1).max(120),
          place: z.string().trim().max(120).nullable().optional(),
          when: z.string().trim().max(40).nullable().optional(),
          note: z.string().trim().max(200).nullable().optional(),
        }),
      )
      .max(12)
      .default([]),
    photoId: z.string().uuid().nullable().optional(),
    published: z.boolean().default(true),
  })
  .strict();
contentRouter.get("/website-alumni", async (_req, res) => {
  res.json({ rows: await db().websiteAlumnus.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }) });
});
contentRouter.post("/website-alumni", async (req, res) => {
  const body = parseBody(websiteAlumnusBody, req.body);
  const last = await db().websiteAlumnus.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  const a = await db().websiteAlumnus.create({ data: { ...body, photoId: body.photoId ?? null, sortOrder: (last?.sortOrder ?? 0) + 1 } });
  await audit(req, { area: "CONTENT", action: "alumni.create", summary: `added ${a.name} to the website's alumni`, entityType: "WebsiteAlumnus", entityId: a.id });
  res.status(201).json({ id: a.id });
});
contentRouter.patch("/website-alumni/:id", async (req, res) => {
  const id = idParam(req.params.id, "That alumnus");
  const body = parseBody(websiteAlumnusBody.partial().strict(), req.body);
  const before = await db().websiteAlumnus.findUnique({ where: { id }, select: { photoId: true } });
  if (!before) throw notFound("That alumnus");
  const a = await db().websiteAlumnus.update({ where: { id }, data: body });
  if (body.photoId !== undefined && before.photoId && before.photoId !== body.photoId) await deleteWebsitePhoto(before.photoId);
  await audit(req, { area: "CONTENT", action: "alumni.update", summary: `updated ${a.name} on the website`, entityType: "WebsiteAlumnus", entityId: id });
  res.json({ ok: true });
});
contentRouter.delete("/website-alumni/:id", async (req, res) => {
  const id = idParam(req.params.id, "That alumnus");
  const a = await db().websiteAlumnus.findUnique({ where: { id } });
  if (!a) throw notFound("That alumnus");
  await db().websiteAlumnus.delete({ where: { id } });
  if (a.photoId) await deleteWebsitePhoto(a.photoId);
  await audit(req, { area: "CONTENT", action: "alumni.delete", summary: `removed ${a.name} from the website's alumni`, entityType: "WebsiteAlumnus", entityId: id });
  res.json({ ok: true });
});

// Student feedback videos (the "Hear it from our students" section). Website-only.
const feedbackBody = z
  .object({
    student: z
      .string()
      .trim()
      .min(1, { error: "Add the student's name." })
      .max(100)
      .regex(/^[\p{L}. ]+$/u, { error: "Use letters, dots and spaces only." }),
    headline: z.string().trim().min(1, { error: "Add a headline." }).max(200),
    points: z.array(z.string().trim().min(1).max(200)).min(1, { error: "Add at least one point." }).max(4),
    rating: z.number().int().min(1).max(5).default(5),
    videoId: z.string().uuid().nullable().optional(),
    published: z.boolean().default(true),
  })
  .strict();
contentRouter.post("/website-videos", express.raw({ type: () => true, limit: WEBSITE_VIDEO_MAX_BYTES + 1024 }), async (req, res) => {
  const name = decodeURIComponent(req.get("x-file-name") ?? "").slice(0, 200);
  const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  const v = await saveWebsiteVideo(body, name);
  res.status(201).json({ id: v.id, name: v.originalName, size: v.size, mimeType: v.mimeType });
});
contentRouter.get("/website-feedback", async (_req, res) => {
  res.json({ rows: await db().websiteFeedbackVideo.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }) });
});
contentRouter.post("/website-feedback", async (req, res) => {
  const body = parseBody(feedbackBody, req.body);
  const last = await db().websiteFeedbackVideo.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  const f = await db().websiteFeedbackVideo.create({ data: { ...body, videoId: body.videoId ?? null, sortOrder: (last?.sortOrder ?? 0) + 1 } });
  await audit(req, { area: "CONTENT", action: "feedback.create", summary: `added feedback from ${f.student} to the website`, entityType: "WebsiteFeedbackVideo", entityId: f.id });
  res.status(201).json({ id: f.id });
});
contentRouter.patch("/website-feedback/:id", async (req, res) => {
  const id = idParam(req.params.id, "That feedback");
  const body = parseBody(feedbackBody.partial().strict(), req.body);
  const before = await db().websiteFeedbackVideo.findUnique({ where: { id }, select: { videoId: true } });
  if (!before) throw notFound("That feedback");
  const f = await db().websiteFeedbackVideo.update({ where: { id }, data: body });
  if (body.videoId !== undefined && before.videoId && before.videoId !== body.videoId) await deleteWebsiteVideo(before.videoId);
  await audit(req, { area: "CONTENT", action: "feedback.update", summary: `updated feedback from ${f.student} on the website`, entityType: "WebsiteFeedbackVideo", entityId: id });
  res.json({ ok: true });
});
contentRouter.delete("/website-feedback/:id", async (req, res) => {
  const id = idParam(req.params.id, "That feedback");
  const f = await db().websiteFeedbackVideo.findUnique({ where: { id } });
  if (!f) throw notFound("That feedback");
  await db().websiteFeedbackVideo.delete({ where: { id } });
  if (f.videoId) await deleteWebsiteVideo(f.videoId);
  await audit(req, { area: "CONTENT", action: "feedback.delete", summary: `removed feedback from ${f.student} from the website`, entityType: "WebsiteFeedbackVideo", entityId: id });
  res.json({ ok: true });
});

// Website gallery ("Gallery test" screen). Website-only; photos are stored in the website's photo table.
const websiteGalleryBody = z
  .object({
    caption: z.string().trim().min(1, { error: "Add a caption." }).max(200),
    album: z.string().trim().min(1).max(40),
    photoId: z.string().uuid().optional(),
    width: z.number().int().min(1).max(10000).optional(),
    height: z.number().int().min(1).max(10000).optional(),
    featured: z.boolean().optional(),
    published: z.boolean().default(true),
  })
  .strict();
contentRouter.get("/website-gallery", async (_req, res) => {
  res.json({ rows: await db().websiteGalleryItem.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }) });
});
contentRouter.post("/website-gallery", async (req, res) => {
  const body = parseBody(websiteGalleryBody.extend({ photoId: z.string().uuid(), width: z.number().int().min(1).max(10000), height: z.number().int().min(1).max(10000) }), req.body);
  const last = await db().websiteGalleryItem.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  const g = await db().websiteGalleryItem.create({ data: { ...body, sortOrder: (last?.sortOrder ?? 0) + 1 } });
  await audit(req, { area: "CONTENT", action: "gallery.test.create", summary: `added a photo to the website gallery test: ${g.caption}`, entityType: "WebsiteGalleryItem", entityId: g.id });
  res.status(201).json({ id: g.id });
});
contentRouter.patch("/website-gallery/:id", async (req, res) => {
  const id = idParam(req.params.id, "That photo");
  const body = parseBody(websiteGalleryBody.partial().strict(), req.body);
  if (body.featured === true) {
    const featuredNow = await db().websiteGalleryItem.count({ where: { featured: true, NOT: { id } } });
    if (featuredNow >= 10) throw conflict("Only 10 photos can be featured. Unfeature one first.");
  }
  const g = await db().websiteGalleryItem.update({ where: { id }, data: body }).catch(() => null);
  if (!g) throw notFound("That photo");
  await audit(req, { area: "CONTENT", action: "gallery.test.update", summary: `updated a website gallery test photo: ${g.caption}`, entityType: "WebsiteGalleryItem", entityId: id });
  res.json({ ok: true });
});
contentRouter.delete("/website-gallery/:id", async (req, res) => {
  const id = idParam(req.params.id, "That photo");
  const g = await db().websiteGalleryItem.findUnique({ where: { id } });
  if (!g) throw notFound("That photo");
  await db().websiteGalleryItem.delete({ where: { id } });
  await deleteWebsitePhoto(g.photoId);
  await audit(req, { area: "CONTENT", action: "gallery.test.delete", summary: `removed a photo from the website gallery test: ${g.caption}`, entityType: "WebsiteGalleryItem", entityId: id });
  res.json({ ok: true });
});

// Website photos: stored in their own table and on disk, never in the shared file table.
contentRouter.post("/website-photos", express.raw({ type: () => true, limit: WEBSITE_PHOTO_MAX_BYTES + 1024 }), async (req, res) => {
  const name = decodeURIComponent(req.get("x-file-name") ?? "").slice(0, 200);
  const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  const p = await saveWebsitePhoto(body, name);
  res.status(201).json({ id: p.id, name: p.originalName, size: p.size, mimeType: p.mimeType });
});

// ── Enquiries ──
contentRouter.get("/enquiries", async (req, res) => {
  const { status } = parseQuery(z.object({ status: z.enum(["NEW", "READ", "ARCHIVED", "ALL"]).default("ALL") }), req.query);
  const rows = await db().enquiry.findMany({ where: status === "ALL" ? { status: { not: "ARCHIVED" } } : { status }, orderBy: { createdAt: "desc" }, take: 200 });
  res.json({ rows });
});
/** Permanently deletes an enquiry. To hide it but keep it, archive it instead. */
contentRouter.delete("/enquiries/:id", async (req, res) => {
  const id = idParam(req.params.id, "That enquiry");
  const e = await db().enquiry.findUnique({ where: { id }, select: { name: true, status: true } });
  if (!e) throw notFound("That enquiry");
  await db().enquiry.delete({ where: { id } });
  await audit(req, { area: "CONTENT", action: "enquiry.delete", summary: `deleted an enquiry from ${e.name} (${e.status.toLowerCase()})`, entityType: "Enquiry", entityId: id });
  res.json({ ok: true });
});
contentRouter.post("/enquiries/:id/status", async (req, res) => {
  const { status } = parseBody(z.object({ status: z.enum(["NEW", "READ", "ARCHIVED"]) }).strict(), req.body);
  const e = await db().enquiry.update({ where: { id: idParam(req.params.id, "That enquiry") }, data: { status } }).catch(() => null);
  if (!e) throw notFound("That enquiry");
  res.json({ ok: true });
});

// ───────────────────────────── Public (website) ─────────────────────────────
export const publicContentRouter = Router();
publicContentRouter.get("/", async (_req, res) => {
  const [gallery, achievements, testimonials] = await Promise.all([
    db().galleryItem.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }], take: 200 }),
    db().achievement.findMany({ where: { published: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }] }),
    db().testimonial.findMany({ where: { published: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }] }),
  ]);
  const link = (fileId: string | null) => (fileId ? `/v1/public/files/${signFileToken(fileId, 24 * 60)}` : null);
  res.set("Cache-Control", "public, max-age=300");
  res.json({
    gallery: gallery.map((g) => ({ id: g.id, title: g.title, album: g.album, takenOn: g.takenOn ? ymd(g.takenOn) : null, onHomepage: g.onHomepage, image: link(g.fileId) })),
    achievements: achievements.map((a) => ({ id: a.id, title: a.title, studentName: a.studentName, detail: a.detail, year: a.year, image: link(a.fileId) })),
    testimonials: testimonials.map((t) => ({ id: t.id, author: t.author, role: t.role, quote: t.quote, rating: t.rating })),
  });
});

/** The website's tutors, published only. The photo is served by the backend, so the website can show it. */
publicContentRouter.get("/tutors", async (_req, res) => {
  const rows = await db().websiteTutor.findMany({ where: { published: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
  res.json({
    rows: rows.map((t) => ({
      id: t.id,
      name: t.name,
      headline: t.headline,
      tags: t.tags,
      teaches: t.teaches,
      path: t.path,
      photo: t.photoId ? `/v1/public/content/tutors/${t.id}/photo` : null,
    })),
  });
});
publicContentRouter.get("/tutors/:id/photo", async (req, res) => {
  const t = await db().websiteTutor.findUnique({ where: { id: idParam(req.params.id, "That tutor") } });
  const photo = t?.published && t.photoId ? await db().websitePhoto.findUnique({ where: { id: t.photoId } }) : null;
  if (!photo) throw notFound("That photo");
  streamWebsitePhoto(photo, res);
});
publicContentRouter.get("/photos/:id", async (req, res) => {
  const photo = await db().websitePhoto.findUnique({ where: { id: idParam(req.params.id, "That photo") } });
  if (!photo) throw notFound("That photo");
  streamWebsitePhoto(photo, res);
});

/** The website's achievement cards, published only. */
publicContentRouter.get("/website-achievements", async (_req, res) => {
  const rows = await db().websiteAchievement.findMany({ where: { published: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
  res.json({
    rows: rows.map((a) => ({
      id: a.id,
      category: a.category,
      award: a.award,
      student: a.student,
      grade: a.grade,
      year: a.year,
      photo: a.photoId ? `/v1/public/content/photos/${a.photoId}` : null,
    })),
  });
});

/** The website's alumni, published only. */
publicContentRouter.get("/website-alumni", async (_req, res) => {
  const rows = await db().websiteAlumnus.findMany({ where: { published: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
  res.json({
    rows: rows.map((a) => ({
      id: a.id,
      name: a.name,
      headline: a.headline,
      tags: a.tags,
      path: a.path,
      photo: a.photoId ? `/v1/public/content/photos/${a.photoId}` : null,
    })),
  });
});

/** The website's student feedback videos, published only. */
publicContentRouter.get("/website-feedback", async (_req, res) => {
  const rows = await db().websiteFeedbackVideo.findMany({ where: { published: true, videoId: { not: null } }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
  res.json({
    rows: rows.map((f) => ({ id: f.id, student: f.student, headline: f.headline, points: f.points, rating: f.rating, video: f.videoId ? `/v1/public/content/website-videos/${f.videoId}` : null })),
  });
});
publicContentRouter.get("/website-videos/:id", async (req, res) => {
  const v = await db().websiteVideo.findUnique({ where: { id: idParam(req.params.id, "That video") } });
  if (!v) throw notFound("That video");
  await streamWebsiteVideo(v, req, res);
});

/** The website's gallery photos, published only, in order. */
publicContentRouter.get("/website-gallery", async (_req, res) => {
  const rows = await db().websiteGalleryItem.findMany({ where: { published: true }, orderBy: [{ featured: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }] });
  res.json({
    rows: rows.map((g) => ({ id: g.id, caption: g.caption, album: g.album, width: g.width, height: g.height, photo: `/v1/public/content/photos/${g.photoId}` })),
  });
});

export const enquiryIntakeRouter = Router();
const enquiryBody = z
  .object({
    name: z.string().trim().min(1).max(100),
    mobile: mobileSchema,
    email: z.string().trim().max(254).optional().default(""),
    grade: z.string().trim().max(20).optional().default(""),
    interests: z.array(z.string().trim().max(40)).max(20).default([]),
    message: z.string().trim().min(1).max(500),
    source: z.string().trim().max(30).default("website"),
    company: z.string().max(200).optional(),
  })
  .strict();

enquiryIntakeRouter.post("/", async (req, res) => {
  if (!req.ctx.internal) throw forbidden();
  const body = parseBody(enquiryBody, req.body);
  if (body.company) {
    res.status(202).json({ ok: true }); // honeypot
    return;
  }
  const e = await db().enquiry.create({
    data: { name: body.name, mobile: body.mobile, email: body.email || null, grade: body.grade || null, interests: body.interests, message: body.message, source: body.source },
  });
  await notifyAdmins({ category: "SYSTEM", title: "New website enquiry", body: `${e.name}${e.grade ? ` · ${e.grade}` : ""}: ${e.message.slice(0, 120)}`, actionLabel: "Open", href: "/admin/website?tab=enquiries" });
  res.status(201).json({ ok: true });
});
