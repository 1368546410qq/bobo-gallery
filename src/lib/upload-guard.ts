import { createHmac } from "node:crypto";
import { and, eq, gte } from "drizzle-orm";
import { getDb } from "./db/client";
import { auditLog, type ItemKind } from "./db/schema";
import { appSecret, env } from "./env";
import { newAuditId } from "./ids";
import { consume } from "./ratelimit";

export const BYTES_PER_MB = 1024 * 1024;
export const DAY_MS = 24 * 60 * 60 * 1000;

export const ACCEPTED_LABEL = "JPG / PNG / WEBP / AVIF / GIF / MP4 / WEBM / MOV";

export const ACCEPTED_KINDS: readonly ItemKind[] = ["image", "gif", "video"];

/** Per-IP daily file count cap. The byte cap comes from env.DAILY_UPLOAD_QUOTA_MB. */
export const DAILY_UPLOAD_MAX_FILES = 20;

type HeaderBag = { get(name: string): string | null };

/**
 * Resolves the caller address in order of trustworthiness.
 * cf-connecting-ip is written by Cloudflare and cannot be forged through the tunnel;
 * x-real-ip is set by the reverse proxy; for raw X-Forwarded-For only the RIGHT-MOST hop
 * is the one our own proxy appended, so a client-supplied left-most value is ignored.
 */
export function clientIp(headers: HeaderBag): string {
  const cf = headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const real = headers.get("x-real-ip")?.trim();
  if (real) return real;
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded.split(",").map((hop) => hop.trim()).filter(Boolean);
    const nearest = hops.at(-1);
    if (nearest) return nearest;
  }
  return "0.0.0.0";
}

/** The raw IP never reaches the database: only this keyed hash is stored. */
export function hashIp(ip: string): string {
  return createHmac("sha256", appSecret()).update(ip).digest("hex");
}

export function ipHashFromHeaders(headers: HeaderBag): string {
  return hashIp(clientIp(headers));
}

export function requestIpHash(req: Request): string {
  return ipHashFromHeaders(req.headers);
}

export function startOfDay(now: number): number {
  return now - (now % DAY_MS);
}

function startOfNextDay(now: number): number {
  return startOfDay(now) + DAY_MS;
}

export type QuotaDecision =
  | { allowed: true }
  | { allowed: false; message: string; resetAt: number };

function bytesFromDetail(detail: string | null): number {
  if (!detail) return 0;
  try {
    const parsed: unknown = JSON.parse(detail);
    if (parsed && typeof parsed === "object" && "bytes" in parsed) {
      const value = (parsed as { bytes?: unknown }).bytes;
      if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
    }
  } catch {
    // Malformed detail rows simply do not count towards the quota.
  }
  return 0;
}

function bytesUsedToday(ipHash: string, now: number): number {
  const rows = getDb()
    .select({ detail: auditLog.detail })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.action, "upload"),
        eq(auditLog.ipHash, ipHash),
        gte(auditLog.createdAt, startOfDay(now)),
      ),
    )
    .all();
  let total = 0;
  for (const row of rows) total += bytesFromDetail(row.detail);
  return total;
}

/**
 * Daily quota gate, evaluated before a single byte is streamed to disk.
 * The counter bucket also counts rejected attempts, which is intentional: retries cost quota.
 */
export function checkUploadQuota(ipHash: string, declaredBytes: number): QuotaDecision {
  const now = Date.now();
  const counter = consume(`upload:ip:${ipHash}`, DAILY_UPLOAD_MAX_FILES, DAY_MS);
  if (!counter.allowed) {
    return {
      allowed: false,
      message: `今日上传次数已用完（每日 ${DAILY_UPLOAD_MAX_FILES} 个），请明天再来`,
      resetAt: counter.resetAt,
    };
  }
  const budget = Math.max(1, env.DAILY_UPLOAD_QUOTA_MB) * BYTES_PER_MB;
  const used = bytesUsedToday(ipHash, now);
  if (used + Math.max(0, declaredBytes) > budget) {
    return {
      allowed: false,
      message: `今日上传流量已用完（每日上限 ${env.DAILY_UPLOAD_QUOTA_MB}MB），请明天再来`,
      resetAt: startOfNextDay(now),
    };
  }
  return { allowed: true };
}

/** Audit trail doubles as the byte ledger the quota reads back. */
export function recordUploadUsage(input: {
  ipHash: string;
  bytes: number;
  itemId: string;
  ua?: string | null;
}): void {
  getDb()
    .insert(auditLog)
    .values({
      id: newAuditId(),
      action: "upload",
      actorKind: "visitor",
      itemId: input.itemId,
      ipHash: input.ipHash,
      ua: input.ua ?? null,
      detail: JSON.stringify({ bytes: input.bytes }),
      createdAt: Date.now(),
    })
    .run();
}
