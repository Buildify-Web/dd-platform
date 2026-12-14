import { randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Response } from "express";
import { env } from "../config/env";
import { db } from "../lib/db";
import { badRequest } from "../lib/errors";

/**
 * Photos for the website only (tutors). Kept in their own table, apart from the shared file table, and
 * on disk under <UPLOAD_DIR>/website. Nothing here touches the rest of the app's data.
 */
export const WEBSITE_PHOTO_MAX_BYTES = 2 * 1024 * 1024;

function imageType(buf: Buffer): { mime: string; ext: string } | null {
  const hex = buf.subarray(0, 12).toString("hex");
  if (hex.startsWith("ffd8ff")) return { mime: "image/jpeg", ext: "jpg" };
  if (hex.startsWith("89504e470d0a1a0a")) return { mime: "image/png", ext: "png" };
  if (hex.startsWith("52494646") && buf.subarray(8, 12).toString("ascii") === "WEBP") return { mime: "image/webp", ext: "webp" };
  return null;
}

const root = () => path.resolve(env().UPLOAD_DIR);

export async function saveWebsitePhoto(buf: Buffer, originalName: string) {
  if (!buf.length) throw badRequest("The photo is empty.");
  if (buf.length > WEBSITE_PHOTO_MAX_BYTES) throw badRequest("The photo is too large. Max 2 MB.");
  const type = imageType(buf);
  if (!type) throw badRequest("Use a JPG, PNG or WebP photo.");
  const now = new Date();
  const dir = `website/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const storageKey = `${dir}/${randomBytes(16).toString("hex")}.${type.ext}`;
  await mkdir(path.join(root(), dir), { recursive: true });
  await writeFile(path.join(root(), storageKey), buf, { flag: "wx" });
  const clean = path.basename(originalName).replace(/[^\w.\- ]/g, "_").slice(0, 200) || "photo";
  return db().websitePhoto.create({ data: { originalName: clean, mimeType: type.mime, size: buf.length, storageKey } });
}

export async function deleteWebsitePhoto(id: string) {
  const p = await db().websitePhoto.findUnique({ where: { id } });
  if (!p) return;
  await db().websitePhoto.delete({ where: { id } });
  await unlink(path.join(root(), p.storageKey)).catch(() => undefined);
}

/** Streams a website photo. Only image types are ever stored here. */
export function streamWebsitePhoto(p: { mimeType: string; storageKey: string }, res: Response) {
  res.set("Content-Type", p.mimeType);
  res.set("Cache-Control", "public, max-age=300");
  res.set("X-Content-Type-Options", "nosniff");
  createReadStream(path.join(root(), p.storageKey))
    .on("error", () => res.status(404).end())
    .pipe(res);
}
