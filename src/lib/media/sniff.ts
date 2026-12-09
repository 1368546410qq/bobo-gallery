import { promises as fsp } from "node:fs";
import type { ItemKind } from "../db/schema";

/**
 * Magic-byte identification over a fixed allowlist.
 * Hand-rolled on purpose: `file-type` ships an ESM dependency graph that Turbopack
 * externalises badly (strtok3 blows up at runtime in a production build), and this
 * check is security-relevant enough that it should be auditable in one screen.
 */

type Entry = { kind: ItemKind; ext: string; mime: string };

const ascii = (buf: Buffer, start: number, length: number): string =>
  buf.subarray(start, start + length).toString("latin1");

const FTYP_IMAGE_BRANDS = new Set(["avif", "avis"]);
const FTYP_QUICKTIME = "qt  ";

const IMAGE_BRANDS: Record<string, Entry> = {
  png: { kind: "image", ext: "png", mime: "image/png" },
  jpg: { kind: "image", ext: "jpg", mime: "image/jpeg" },
  gif: { kind: "gif", ext: "gif", mime: "image/gif" },
  webp: { kind: "image", ext: "webp", mime: "image/webp" },
  avif: { kind: "image", ext: "avif", mime: "image/avif" },
  mp4: { kind: "video", ext: "mp4", mime: "video/mp4" },
  mov: { kind: "video", ext: "mov", mime: "video/quicktime" },
  webm: { kind: "video", ext: "webm", mime: "video/webm" },
};

export type Snipped = { mime: string; ext: string; kind: ItemKind };

export class UnsupportedTypeError extends Error {
  constructor(readonly detected: string) {
    super(`unsupported media type: ${detected}`);
    this.name = "UnsupportedTypeError";
  }
}

function identify(head: Buffer): keyof typeof IMAGE_BRANDS | null {
  if (head.length >= 8) {
    if (head[0] === 0x89 && ascii(head, 1, 3) === "PNG" && head[4] === 0x0d && head[5] === 0x0a) return "png";
  }
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "jpg";
  if (head.length >= 6) {
    const sig = ascii(head, 0, 6);
    if (sig === "GIF87a" || sig === "GIF89a") return "gif";
  }
  if (head.length >= 12 && ascii(head, 0, 4) === "RIFF" && ascii(head, 8, 4) === "WEBP") return "webp";
  if (head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) {
    return "webm";
  }
  if (head.length >= 12 && ascii(head, 4, 4) === "ftyp") {
    const brand = ascii(head, 8, 4);
    if (FTYP_IMAGE_BRANDS.has(brand)) return "avif";
    if (brand === FTYP_QUICKTIME) return "mov";
    return "mp4";
  }
  return null;
}

/** Throws UnsupportedTypeError for anything outside the allowlist; the client mime never matters. */
export async function sniff(file: string): Promise<Snipped> {
  const handle = await fsp.open(file, "r");
  const head = Buffer.alloc(32);
  try {
    await handle.read(head, 0, 32, 0);
  } finally {
    await handle.close();
  }
  const found = identify(head);
  if (!found) throw new UnsupportedTypeError(head.subarray(0, 8).toString("hex"));
  return IMAGE_BRANDS[found]!;
}
