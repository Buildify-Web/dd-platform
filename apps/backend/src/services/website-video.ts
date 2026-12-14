import { randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Request, Response } from "express";
import { env } from "../config/env";
import { db } from "../lib/db";
import { badRequest, notFound } from "../lib/errors";

/**
 * Student feedback videos for the website. Kept in their own table, apart from everything else, and on disk
 * under <UPLOAD_DIR>/website. Only MP4 files up to 10 MB are accepted.
 */
export const WEBSITE_VIDEO_MAX_BYTES = 10 * 1024 * 1024;

/** MP4 files have "ftyp" at byte 4. */
function isMp4(buf: Buffer): boolean {
  return buf.length > 12 && buf.subarray(4, 8).toString("ascii") === "ftyp";
}

const root = () => path.resolve(env().UPLOAD_DIR);

export async function saveWebsiteVideo(buf: Buffer, originalName: string) {
  if (!buf.length) throw badRequest("The video is empty.");
  if (buf.length > WEBSITE_VIDEO_MAX_BYTES) throw badRequest("The video is too large. Max 10 MB.");
  if (!isMp4(buf)) throw badRequest("Use an MP4 video.");
  const now = new Date();
  const dir = `website/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const storageKey = `${dir}/${randomBytes(16).toString("hex")}.mp4`;
  await mkdir(path.join(root(), dir), { recursive: true });
  await writeFile(path.join(root(), storageKey), buf, { flag: "wx" });
  const clean = path.basename(originalName).replace(/[^\w.\- ]/g, "_").slice(0, 200) || "video.mp4";
  return db().websiteVideo.create({ data: { originalName: clean, mimeType: "video/mp4", size: buf.length, storageKey } });
}

export async function deleteWebsiteVideo(id: string) {
  const v = await db().websiteVideo.findUnique({ where: { id } });
  if (!v) return;
  await db().websiteVideo.delete({ where: { id } });
  await unlink(path.join(root(), v.storageKey)).catch(() => undefined);
}

/** Streams a video, honouring Range requests so the player can seek. */
export async function streamWebsiteVideo(v: { mimeType: string; storageKey: string }, req: Request, res: Response) {
  const file = path.join(root(), v.storageKey);
  let size: number;
  try {
    size = (await stat(file)).size;
  } catch {
    throw notFound("That video");
  }
  res.set("Content-Type", v.mimeType);
  res.set("Accept-Ranges", "bytes");
  res.set("Cache-Control", "public, max-age=300");
  res.set("X-Content-Type-Options", "nosniff");
  const range = req.headers.range;
  const match = range ? /^bytes=(\d*)-(\d*)$/.exec(range) : null;
  if (match && (match[1] || match[2])) {
    const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
    const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
    if (start > end || start >= size) {
      res.status(416).set("Content-Range", `bytes */${size}`).end();
      return;
    }
    res.status(206);
    res.set("Content-Range", `bytes ${start}-${end}/${size}`);
    res.set("Content-Length", String(end - start + 1));
    createReadStream(file, { start, end }).on("error", () => res.status(404).end()).pipe(res);
    return;
  }
  res.set("Content-Length", String(size));
  createReadStream(file).on("error", () => res.status(404).end()).pipe(res);
}
