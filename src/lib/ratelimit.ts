import { eq, lt } from "drizzle-orm";
import { getDb } from "./db/client";
import { rateLimits } from "./db/schema";

export type LimitResult = { allowed: boolean; remaining: number; resetAt: number };

/** Fixed-window counter backed by SQLite so limits survive restarts. */
export function consume(bucket: string, limit: number, windowMs: number): LimitResult {
  const db = getDb();
  const now = Date.now();
  const row = db.select().from(rateLimits).where(eq(rateLimits.bucket, bucket)).get();
  if (!row || row.expiresAt <= now) {
    const next = { bucket, count: 1, windowStart: now, expiresAt: now + windowMs };
    db.insert(rateLimits)
      .values(next)
      .onConflictDoUpdate({
        target: rateLimits.bucket,
        set: { count: 1, windowStart: now, expiresAt: next.expiresAt },
      })
      .run();
    return { allowed: true, remaining: limit - 1, resetAt: next.expiresAt };
  }
  if (row.count >= limit) return { allowed: false, remaining: 0, resetAt: row.expiresAt };
  db.update(rateLimits).set({ count: row.count + 1 }).where(eq(rateLimits.bucket, bucket)).run();
  return { allowed: true, remaining: limit - row.count - 1, resetAt: row.expiresAt };
}

export function purgeExpired(now = Date.now()): void {
  getDb().delete(rateLimits).where(lt(rateLimits.expiresAt, now)).run();
}
