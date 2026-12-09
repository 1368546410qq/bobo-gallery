import { promises as fsp } from "node:fs";
import sharp from "sharp";
import type { AssetRole, ItemKind } from "../db/schema";

// Same EBUSY guard as probe.ts: a delete right after deriving must not hit a held handle.
sharp.cache({ files: 0 });
import { storage } from "../storage";
import { ffmpegPath, hasFfmpeg, run } from "./ffmpeg";

const THUMB_W = 400;
const PREVIEW_W = 1600;
const LOOP_W = 720;

export type Derived = {
  role: AssetRole;
  name: string;
  width: number;
  height: number;
  bytes: number;
  format: string;
};

export type DeriveOutput = { assets: Derived[]; blurDataUrl: string };

async function webpTo(src: string, dest: string, width: number) {
  const info = await sharp(src, { animated: false })
    .rotate()
    .resize({ width, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 78, effort: 4 })
    .toFile(dest);
  return { width: info.width, height: info.height, bytes: info.size };
}

async function blurDataUrl(src: string): Promise<string> {
  const buf = await sharp(src, { animated: false })
    .rotate()
    .resize({ width: 24, height: 24, fit: "inside" })
    .webp({ quality: 40 })
    .toBuffer();
  return `data:image/webp;base64,${buf.toString("base64")}`;
}

async function frameToPng(src: string, dest: string, atSeconds: number): Promise<boolean> {
  const res = await run(
    ffmpegPath(),
    ["-y", "-v", "error", "-ss", String(atSeconds), "-i", src, "-frames:v", "1", dest],
    60_000,
  );
  return res.code === 0;
}

async function gifLoopToMp4(src: string, dest: string): Promise<boolean> {
  const res = await run(
    ffmpegPath(),
    [
      "-y", "-v", "error", "-i", src, "-an",
      "-vf", "scale=w='trunc(min(720,iw)/2)*2':h='-2':flags=lanczos,fps=15",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-profile:v", "main", "-crf", "26",
      "-movflags", "+faststart", dest,
    ],
    120_000,
  );
  if (res.code !== 0) await fsp.rm(dest, { force: true });
  return res.code === 0;
}

async function transcodeToMp4(src: string, dest: string): Promise<boolean> {
  const res = await run(
    ffmpegPath(),
    [
      "-y", "-v", "error", "-i", src,
      "-vf", "scale=w='trunc(min(1920,iw)/2)*2':h='-2':flags=lanczos",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", dest,
    ],
    300_000,
  );
  if (res.code !== 0) await fsp.rm(dest, { force: true });
  return res.code === 0;
}

async function statOf(file: string) {
  const st = await fsp.stat(file);
  return st.size;
}

/**
 * Builds every web-facing derivative for an item that already sits in the blob store.
 * Never throws on a missing ffmpeg: video-only extras are skipped and the caller falls back to downloads.
 */
export async function deriveAssets(input: {
  srcPath: string;
  key: string;
  kind: ItemKind;
}): Promise<DeriveOutput> {
  const { srcPath, key, kind } = input;
  const dir = storage.derivedDir(key);
  await fsp.mkdir(dir, { recursive: true });

  const assets: Derived[] = [];
  const push = (role: AssetRole, name: string, info: { width: number; height: number }, bytes: number, format: string) =>
    assets.push({ role, name, width: info.width, height: info.height, bytes, format });

  let blur = "";

  if (kind === "image" || kind === "gif") {
    const thumbName = "thumb.webp";
    const previewName = "preview.webp";
    const thumb = await webpTo(srcPath, storage.derivedPath(key, thumbName), THUMB_W);
    push("thumb", thumbName, thumb, thumb.bytes, "webp");
    const preview = await webpTo(srcPath, storage.derivedPath(key, previewName), PREVIEW_W);
    push("preview", previewName, preview, preview.bytes, "webp");
    blur = await blurDataUrl(srcPath);

    if (kind === "gif") {
      const haveFfmpeg = await hasFfmpeg();
      if (haveFfmpeg) {
        const loopName = "loop.mp4";
        const ok = await gifLoopToMp4(srcPath, storage.derivedPath(key, loopName));
        if (ok) {
          const bytes = await statOf(storage.derivedPath(key, loopName));
          push("loop", loopName, { width: Math.min(LOOP_W, preview.width), height: preview.height }, bytes, "mp4");
        }
      }
    }
  } else {
    const haveFfmpeg = await hasFfmpeg();
    let posterSrc: string | null = null;
    const posterPng = storage.derivedPath(key, "poster.png");
    if (haveFfmpeg) {
      const ok = (await frameToPng(srcPath, posterPng, 1)) || (await frameToPng(srcPath, posterPng, 0));
      if (ok) posterSrc = posterPng;
    }
    if (posterSrc) {
      const thumbName = "thumb.webp";
      const previewName = "preview.webp";
      const thumb = await webpTo(posterSrc, storage.derivedPath(key, thumbName), THUMB_W);
      push("thumb", thumbName, thumb, thumb.bytes, "webp");
      const preview = await webpTo(posterSrc, storage.derivedPath(key, previewName), PREVIEW_W);
      push("preview", previewName, preview, preview.bytes, "webp");
      blur = await blurDataUrl(posterSrc);
      await fsp.rm(posterPng, { force: true });
    } else {
      // No ffmpeg: keep an explicit poster for the UI, generated from a placeholder.
      const thumbName = "thumb.webp";
      const placeholder = await sharp({
        create: { width: 16, height: 9, channels: 3, background: { r: 20, g: 18, b: 16 } },
      })
        .webp({ quality: 60 })
        .toFile(storage.derivedPath(key, thumbName));
      push("thumb", thumbName, placeholder, placeholder.size, "webp");
      blur = "";
    }
  }

  return { assets, blurDataUrl: blur };
}
