import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "../../../lib/db/client";
import {
  assets,
  auditLog,
  items,
  visitors,
  type ItemKind,
  type ItemStatus,
} from "../../../lib/db/schema";

export type AdminItemRow = typeof items.$inferSelect & { thumbFile: string };

export type AdminItemFilters = {
  status?: ItemStatus | null;
  kind?: ItemKind | null;
  limit?: number;
  /** 1-based page index; the table pages because 200+ rows of images is a heavy page. */
  page?: number;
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
  const visitorIds = [...new Set(rows.flatMap((row) => row.uploaderVisitorId ? [row.uploaderVisitorId] : []))];
  const names = new Map(visitorIds.length ? getDb().select({ id: visitors.id, name: visitors.name })
    .from(visitors).where(inArray(visitors.id, visitorIds)).all().map(({ id, name }) => [id, name]) : []);
  return rows.map((row) => ({ ...row, thumbFile: thumbs.get(row.id) ?? "orig",
    uploaderName: (row.uploaderVisitorId ? names.get(row.uploaderVisitorId) : null) ?? row.uploaderName,
  }));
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

export const ADMIN_PAGE_SIZE = 100;

function adminWhere(filters: AdminItemFilters) {
  const parts = [];
  if (filters.status) parts.push(eq(items.status, filters.status));
  if (filters.kind) parts.push(eq(items.kind, filters.kind));
  return parts.length > 0 ? and(...parts) : undefined;
}

export function listAdminItems(filters: AdminItemFilters = {}): AdminItemRow[] {
  const limit = filters.limit ?? ADMIN_PAGE_SIZE;
  const page = Math.max(1, Math.trunc(filters.page ?? 1));
  return attachThumbs(
    getDb()
      .select()
      .from(items)
      .where(adminWhere(filters))
      .orderBy(desc(items.createdAt), desc(items.id))
      .limit(limit)
      .offset((page - 1) * limit)
      .all(),
  );
}

/** Total for the current filter, so the page can stop pretending it shows everything. */
export function countAdminItems(filters: AdminItemFilters = {}): number {
  return getDb().select().from(items).where(adminWhere(filters)).all().length;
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
