import { createReadStream, statSync } from "node:fs";
import { eq } from "drizzle-orm";
import { getDb } from "../db/client";
import { items } from "../db/schema";
import { contentDisposition, parseRange } from "../http";
import { storage } from "../storage";

const KEY_RE = /^[a-f0-9]{64}$/;
const ALLOWED_FILES = new Set(["orig", "thumb.webp", "preview.webp", "loop.mp4", "web.mp4"]);

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  avif: "image/avif",
  gif: "image/gif",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
};

export type MediaScope = "public" | "admin";

export type MediaRequest = {
  key: string;
  file: string;
  req: Request;
  cacheControl: string;
  scope: MediaScope;
  forceDownload?: string | null;
};

function notFound(): Response {
  return new Response("Not found", { status: 404, headers: { "x-content-type-options": "nosniff" } });
}

export function resolveItemByKey(key: string) {
  return getDb().select().from(items).where(eq(items.storageKey, key)).get();
}

/**
 * Wraps a read stream for Response, and survives the client hanging up.
 * Browsers abort image requests all the time (lazy loading, a new page, a closed tab);
 * Readable.toWeb keeps pushing into a controller that is already closed and takes the
 * whole server process down with an uncaught ERR_INVALID_STATE. Coping with that here —
 * dropping late chunks and destroying the file handle on cancel — is what keeps the
 * process alive under normal browsing.
 */
function fileStream(file: string, range?: { start: number; end: number }): ReadableStream<Uint8Array> {
  const reader = range ? createReadStream(file, range) : createReadStream(file);
  return new ReadableStream<Uint8Array>({
    start(controller) {
      reader.on("data", (chunk) => {
        try {
          controller.enqueue(typeof chunk === "string" ? new TextEncoder().encode(chunk) : new Uint8Array(chunk));
        } catch {
          // The client is gone; stop reading instead of throwing on every chunk.
          reader.destroy();
        }
      });
      reader.on("end", () => {
        try {
          controller.close();
        } catch {
          // Already cancelled.
        }
      });
      reader.on("error", (err) => {
        try {
          controller.error(err);
        } catch {
          // Already cancelled.
        }
      });
    },
    cancel() {
      reader.destroy();
    },
  });
}

/** Serves one binary from the content-addressed store, with Range support for video seeking. */
export function serveMedia(input: MediaRequest): Response {
  const { key, file, req, cacheControl, scope, forceDownload } = input;
  if (!KEY_RE.test(key) || !ALLOWED_FILES.has(file)) return notFound();
  const row = resolveItemByKey(key);
  if (!row) return notFound();
  // Public surface only ever sees approved content; moderation is enforced here, not in the UI.
  if (scope === "public" && (row.status !== "approved" || row.deletedAt !== null)) return notFound();

  const isOriginal = file === "orig";
  if (!isOriginal && file.endsWith(".mp4") && row.kind !== "video" && row.kind !== "gif") return notFound();

  const abs = isOriginal ? storage.originalPath(key, row.ext) : storage.derivedPath(key, file);
  let size: number;
  try {
    size = statSync(abs).size;
    if (size <= 0) return notFound();
  } catch {
    return notFound();
  }

  const contentType = isOriginal
    ? (MIME_BY_EXT[row.ext] ?? "application/octet-stream")
    : file.endsWith(".mp4")
      ? "video/mp4"
      : "image/webp";

  const headers = new Headers({
    "content-type": contentType,
    "accept-ranges": "bytes",
    "cache-control": cacheControl,
    "x-content-type-options": "nosniff",
    etag: `"${key}-${file}"`,
  });
  if (isOriginal) {
    headers.set(
      "content-disposition",
      contentDisposition(forceDownload ?? row.originalName, forceDownload ? "attachment" : "inline"),
    );
  }

  const ifNoneMatch = req.headers.get("if-none-match");
  if (ifNoneMatch === headers.get("etag")) return new Response(null, { status: 304, headers });

  const range = parseRange(req.headers.get("range"), size);

  if (range) {
    const { start, end } = range;
    const length = end - start + 1;
    headers.set("content-range", `bytes ${start}-${end}/${size}`);
    headers.set("content-length", String(length));
    return new Response(fileStream(abs, { start, end }), { status: 206, headers });
  }

  headers.set("content-length", String(size));
  return new Response(fileStream(abs), { status: 200, headers });
}

export const IMMUTABLE_CACHE = "public, max-age=31536000, immutable";
export const PRIVATE_CACHE = "private, no-store";
