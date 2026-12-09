import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "../../../lib/db/client";
import {
  assets,
  auditLog,
  items,
  type ItemKind,
  type ItemStatus,
} from "../../../lib/db/schema";

export type AdminItemRow = typeof items.$inferSelect & { thumbFile: string };

export type AdminItemFilters = {
  status?: ItemStatus | null;
  kind?: ItemKind | null;
  limit?: number;
};

function attachThumbs(rows: (typeof items.$inferSelect)[]): AdminItemRow[] {
  if (rows.length === 0) return [];
  const assetRows = getDb()
    .select({ itemId: assets.itemId, role: assets.role, key: assets.key })
    .from(assets)
    .where(
      inArray(
        assets.itemId,
        rows.map((row) => row.id),
      ),
    )
    .all();
  const thumbs = new Map<string, string>();
  for (const asset of assetRows) {
    if (asset.role === "thumb") thumbs.set(asset.itemId, asset.key);
  }
  return rows.map((row) => ({ ...row, thumbFile: thumbs.get(row.id) ?? "orig" }));
}

/** Moderation queue: newest pending items first. */
export function listPendingItems(limit = 100): AdminItemRow[] {
  const rows = getDb()
    .select()
    .from(items)
    .where(and(eq(items.status, "pending"), isNull(items.deletedAt)))
    .orderBy(desc(items.createdAt), desc(items.id))
    .limit(limit)
    .all();
  return attachThumbs(rows);
}

export function countPendingItems(): number {
  return getDb()
    .select({ id: items.id })
    .from(items)
    .where(and(eq(items.status, "pending"), isNull(items.deletedAt)))
    .all().length;
}

export function listAdminItems(filters: AdminItemFilters = {}): AdminItemRow[] {
  const limit = filters.limit ?? 200;
  const db = getDb();
  if (filters.status && filters.kind) {
    return attachThumbs(
      db
        .select()
        .from(items)
        .where(and(eq(items.status, filters.status), eq(items.kind, filters.kind)))
        .orderBy(desc(items.createdAt), desc(items.id))
        .limit(limit)
        .all(),
    );
  }
  if (filters.status) {
    return attachThumbs(
      db
        .select()
        .from(items)
        .where(eq(items.status, filters.status))
        .orderBy(desc(items.createdAt), desc(items.id))
        .limit(limit)
        .all(),
    );
  }
  if (filters.kind) {
    return attachThumbs(
      db
        .select()
        .from(items)
        .where(eq(items.kind, filters.kind))
        .orderBy(desc(items.createdAt), desc(items.id))
        .limit(limit)
        .all(),
    );
  }
  return attachThumbs(
    db.select().from(items).orderBy(desc(items.createdAt), desc(items.id)).limit(limit).all(),
  );
}

export type AuditRow = typeof auditLog.$inferSelect;

export function listAuditRows(limit = 200): AuditRow[] {
  return getDb()
    .select()
    .from(auditLog)
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(limit)
    .all();
}
