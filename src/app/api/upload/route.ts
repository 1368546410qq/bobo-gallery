import { createWriteStream, promises as fsp } from "node:fs";
import { env } from "../../../lib/env";
import { IngestError, ingest } from "../../../lib/media/ingest";
import { UnsupportedTypeError, sniff } from "../../../lib/media/sniff";
import { tmpFilePath } from "../../../lib/storage";
import { readVisitorId } from "../../../lib/visitor";
import {
  ACCEPTED_LABEL,
  BYTES_PER_MB,
  checkUploadQuota,
  recordUploadUsage,
  requestIpHash,
} from "../../../lib/upload-guard";

export const runtime = "nodejs";

const FALLBACK_NAME = "未命名";
const UNSUPPORTED_MESSAGE = `不支持的文件类型，只接受 ${ACCEPTED_LABEL}`;

class PayloadTooLargeError extends Error {
  constructor(readonly limitBytes: number) {
    super(`payload exceeds ${limitBytes} bytes`);
    this.name = "PayloadTooLargeError";
  }
}

function jsonResponse(payload: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function failure(message: string, status: number, extra?: Record<string, unknown>): Response {
  return jsonResponse({ ok: false, error: message, ...extra }, status);
}

function decodeHeader(raw: string | null): string {
  if (!raw) return "";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** Header values are percent-encoded by the browser so CJK names survive the trip. */
function originalNameFrom(raw: string | null): string {
  const decoded = decodeHeader(raw).split(/[\\/]/).pop() ?? "";
  const cleaned = decoded.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return cleaned ? cleaned.slice(0, 180) : FALLBACK_NAME;
}

function uploaderNameFrom(raw: string | null): string | null {
  const decoded = decodeHeader(raw).replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return decoded ? decoded.slice(0, 40) : null;
}

/** The visitor may name the work; an empty title just leaves it untitled. */
function titleFrom(raw: string | null): string | null {
  const decoded = decodeHeader(raw).replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return decoded ? decoded.slice(0, 80) : null;
}

function isNoSpace(err: unknown): boolean {
  if (!err) return false;
  if ((err as { code?: unknown }).code === "ENOSPC") return true;
  const message = err instanceof Error ? err.message : String(err);
  return message.includes("ENOSPC");
}

function describeIngestError(err: IngestError): string {
  const message = err.message.toLowerCase();
  if (err.code === "unsupported_type" || message.includes("unsupported media type")) {
    return UNSUPPORTED_MESSAGE;
  }
  if (message.includes("enospc")) return "磁盘空间不足，请稍后再试";
  if (message.includes("probe") || message.includes("invalid") || message.includes("corrupt")) {
    return "无法解析这个文件，可能已经损坏";
  }
  return "上传处理失败，请稍后再试";
}

/**
 * Streams the raw request body to a temp file while counting bytes, so an oversized
 * payload is aborted mid-flight instead of after it fills the disk.
 */
async function writeBodyToFile(
  body: ReadableStream<Uint8Array>,
  path: string,
  maxBytes: number,
): Promise<number> {
  const out = createWriteStream(path);
  const reader = body.getReader();
  let streamError: Error | null = null;
  out.on("error", (err: Error) => {
    streamError = err;
  });

  let written = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (streamError) throw streamError;
      if (done) break;
      written += value.byteLength;
      if (written > maxBytes) throw new PayloadTooLargeError(maxBytes);
      if (!out.write(value)) {
        await new Promise<void>((resolve, reject) => {
          const onDrain = () => {
            cleanup();
            resolve();
          };
          const onError = (err: Error) => {
            cleanup();
            reject(err);
          };
          const cleanup = () => {
            out.off("drain", onDrain);
            out.off("error", onError);
          };
          out.once("drain", onDrain);
          out.once("error", onError);
        });
      }
    }
    if (streamError) throw streamError;
    await new Promise<void>((resolve, reject) => {
      out.end(() => resolve());
      out.once("error", reject);
    });
    return written;
  } catch (err) {
    out.destroy();
    try {
      await reader.cancel();
    } catch {
      // The stream is already gone; nothing left to release.
    }
    throw err;
  }
}

export async function PUT(req: Request): Promise<Response> {
  const originalName = originalNameFrom(req.headers.get("x-file-name"));
  const uploaderName = uploaderNameFrom(req.headers.get("x-uploader-name"));
  const title = titleFrom(req.headers.get("x-item-title"));
  // Best-effort identity: outside a request scope (tests, tooling) cookies() is unavailable,
  // and an upload must still succeed without it.
  let visitorId: string | null = null;
  try {
    visitorId = await readVisitorId();
  } catch {
    visitorId = null;
  }
  const ipHash = requestIpHash(req);
  const maxBytes = Math.max(1, env.MAX_UPLOAD_MB) * BYTES_PER_MB;

  const declaredRaw = req.headers.get("content-length");
  const declared = declaredRaw ? Number(declaredRaw) : Number.NaN;
  if (Number.isFinite(declared) && declared > maxBytes) {
    return failure(`文件超过 ${env.MAX_UPLOAD_MB}MB 上限，已拒绝`, 413);
  }
  if (!req.body) return failure("请求里没有文件内容", 400);

  const quota = checkUploadQuota(ipHash, Number.isFinite(declared) ? declared : 0);
  if (!quota.allowed) return failure(quota.message, 429, { resetAt: quota.resetAt });

  const tmpPath = tmpFilePath();
  let written: number;
  try {
    written = await writeBodyToFile(req.body, tmpPath, maxBytes);
  } catch (err) {
    await fsp.rm(tmpPath, { force: true });
    if (err instanceof PayloadTooLargeError) {
      return failure(`文件超过 ${env.MAX_UPLOAD_MB}MB 上限，已中止`, 413);
    }
    if (isNoSpace(err)) return failure("磁盘空间不足，请稍后再试", 507);
    return failure("上传中断了，请重新试一次", 400);
  }

  if (written === 0) {
    await fsp.rm(tmpPath, { force: true });
    return failure("文件是空的", 400);
  }

  // Magic-byte check before ingest: the client-supplied mime type is never trusted.
  try {
    await sniff(tmpPath);
  } catch (err) {
    await fsp.rm(tmpPath, { force: true });
    if (err instanceof UnsupportedTypeError) return failure(UNSUPPORTED_MESSAGE, 400);
    console.error("[upload] sniff failed:", err);
    return failure("无法读取这个文件，可能已经损坏", 400);
  }

  try {
    const result = await ingest({
      tmpPath,
      originalName,
      title,
      status: "pending",
      uploaderName,
      uploaderVisitorId: visitorId,
      uploaderIpHash: ipHash,
    });
    recordUploadUsage({
      ipHash,
      bytes: written,
      itemId: result.itemId,
      ua: req.headers.get("user-agent"),
    });
    return jsonResponse({ ok: true, itemId: result.itemId, deduped: result.deduped }, 200);
  } catch (err) {
    if (isNoSpace(err)) return failure("磁盘空间不足，请稍后再试", 507);
    console.error("[upload] ingest failed:", err);
    const message = err instanceof IngestError ? describeIngestError(err) : "上传处理失败，请稍后再试";
    return failure(message, 400);
  }
}
