import { and, desc, eq, inArray, isNull, lt, sql, type SQL } from "drizzle-orm";
import { getDb } from "./db/client";
import {
  assets,
  collectionItems,
  collections,
  itemTags,
  items,
  tags,
  type AssetRole,
  type ItemKind,
} from "./db/schema";

export type Cursor = { createdAt: number; id: string };

export const encodeCursor = (c: Cursor): string => `${c.createdAt}_${c.id}`;

export function decodeCursor(raw: string | null | undefined): Cursor | null {
  if (!raw) return null;
  const idx = raw.indexOf("_");
  if (idx <= 0) return null;
  const createdAt = Number(raw.slice(0, idx));
  const id = raw.slice(idx + 1);
  if (!Number.isFinite(createdAt) || !id) return null;
  return { createdAt, id };
}

export const mediaUrl = (key: string, file: string): string => `/media/${key}/${file}`;

export type WallItem = {
  id: string;
  storageKey: string;
  kind: ItemKind;
  width: number;
  height: number;
  bytes: number;
  durationMs: number | null;
  blurDataUrl: string | null;
  title: string | null;
  createdAt: number;
  thumb: string;
  preview: string | null;
  loop: string | null;
};

export type WallQuery = {
  cursor?: Cursor | null;
  limit?: number;
  tag?: string | null;
  kind?: ItemKind | null;
  collectionSlug?: string | null;
};

export type WallPage = { items: WallItem[]; nextCursor: string | null };

function publicConditions(q: WallQuery): SQL {
  const parts = [eq(items.status, "approved"), isNull(items.deletedAt)];
  if (q.kind) parts.push(eq(items.kind, q.kind));
  if (q.tag) {
    const tagged = getDb()
      .select({ itemId: itemTags.itemId })
      .from(itemTags)
      .innerJoin(tags, eq(tags.id, itemTags.tagId))
      .where(eq(tags.slug, q.tag));
    parts.push(inArray(items.id, tagged));
  }
  if (q.collectionSlug) {
    const inCollection = getDb()
      .select({ itemId: collectionItems.itemId })
      .from(collectionItems)
      .innerJoin(collections, eq(collections.id, collectionItems.collectionId))
      .where(
        and(eq(collections.slug, q.collectionSlug), eq(collections.isPublished, true)),
      );
    parts.push(inArray(items.id, inCollection));
  }
  if (q.cursor) {
    parts.push(
      sql`(${items.createdAt} < ${q.cursor.createdAt} OR (${items.createdAt} = ${q.cursor.createdAt} AND ${items.id} < ${q.cursor.id}))`,
    );
  }
  // parts is never empty: status and deletedAt are always present.
  return and(...parts)!;
}

type ItemRow = typeof items.$inferSelect;

function loadAssetMap(rows: { id: string }[]): Map<string, Map<AssetRole, string>> {
  const byItem = new Map<string, Map<AssetRole, string>>();
  if (rows.length === 0) return byItem;
  const assetRows = getDb()
    .select()
    .from(assets)
    .where(
      inArray(
        assets.itemId,
        rows.map((r) => r.id),
      ),
    )
    .all();
  for (const a of assetRows) {
    const entry = byItem.get(a.itemId) ?? new Map<AssetRole, string>();
    entry.set(a.role, a.key);
    byItem.set(a.itemId, entry);
  }
  return byItem;
}

function toWallItems(rows: ItemRow[], byItem: Map<string, Map<AssetRole, string>>): WallItem[] {
  return rows.map((r) => {
    const roles = byItem.get(r.id);
    const thumbKey = roles?.get("thumb");
    const previewKey = roles?.get("preview");
    const loopKey = roles?.get("loop") ?? roles?.get("web");
    return {
      id: r.id,
      storageKey: r.storageKey,
      kind: r.kind,
      width: r.width,
      height: r.height,
      bytes: r.bytes,
      durationMs: r.durationMs,
      blurDataUrl: r.blurDataUrl,
      title: r.title,
      createdAt: r.createdAt,
      thumb: thumbKey ? mediaUrl(r.storageKey, thumbKey) : mediaUrl(r.storageKey, "orig"),
      preview: previewKey ? mediaUrl(r.storageKey, previewKey) : null,
      loop: loopKey ? mediaUrl(r.storageKey, loopKey) : null,
    };
  });
}

const COLLECTION_WALL_CAP = 300;

/**
 * Curated order for a published collection: collectionItems.sortIndex, not the clock.
 * Returns every member at once (collections are hand-curated sets, so there is no cursor).
 */
export function listCollectionWall(slug: string): WallPage {
  const db = getDb();
  const collection = db
    .select()
    .from(collections)
    .where(and(eq(collections.slug, slug), eq(collections.isPublished, true)))
    .get();
  if (!collection) return { items: [], nextCursor: null };

  const orderedIds = db
    .select({ itemId: collectionItems.itemId })
    .from(collectionItems)
    .where(eq(collectionItems.collectionId, collection.id))
    .orderBy(collectionItems.sortIndex)
    .limit(COLLECTION_WALL_CAP)
    .all()
    .map((row) => row.itemId);
  if (orderedIds.length === 0) return { items: [], nextCursor: null };

  const found = db
    .select()
    .from(items)
    .where(
      and(
        inArray(items.id, orderedIds),
        eq(items.status, "approved"),
        isNull(items.deletedAt),
      ),
    )
    .all();
  const byId = new Map(found.map((row) => [row.id, row]));
  const orderedRows = orderedIds
    .map((id) => byId.get(id))
    .filter((row): row is ItemRow => row !== undefined);

  return { items: toWallItems(orderedRows, loadAssetMap(orderedRows)), nextCursor: null };
}

/** Newest-first cursor pagination over approved items only. */
export function listWall(q: WallQuery = {}): WallPage {
  const limit = Math.min(Math.max(q.limit ?? 48, 1), 96);
  const db = getDb();
  const rows = db
    .select()
    .from(items)
    .where(publicConditions(q))
    .orderBy(desc(items.createdAt), desc(items.id))
    .limit(limit + 1)
    .all();

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const mapped = toWallItems(page, loadAssetMap(page));

  const last = page.at(-1);
  return {
    items: mapped,
    nextCursor: hasMore && last ? encodeCursor({ createdAt: last.createdAt, id: last.id }) : null,
  };
}

export function countPublicItems(): number {
  return getDb().select().from(items).where(and(eq(items.status, "approved"), isNull(items.deletedAt))).all()
    .length;
}

export type ItemDetail = WallItem & {
  originalName: string;
  uploaderName: string | null;
  ext: string;
  tagList: { name: string; slug: string }[];
};

export function getItemDetail(id: string): ItemDetail | null {
  const db = getDb();
  const row = db.select().from(items).where(eq(items.id, id)).get();
  if (!row || row.status !== "approved" || row.deletedAt !== null) return null;

  const roles = new Map<AssetRole, string>();
  for (const a of db.select().from(assets).where(eq(assets.itemId, id)).all()) roles.set(a.role, a.key);

  const tagList = db
    .select({ name: tags.name, slug: tags.slug })
    .from(itemTags)
    .innerJoin(tags, eq(tags.id, itemTags.tagId))
    .where(eq(itemTags.itemId, id))
    .all();

  const thumbKey = roles.get("thumb");
  const previewKey = roles.get("preview");
  const loopKey = roles.get("loop") ?? roles.get("web");

  return {
    id: row.id,
    storageKey: row.storageKey,
    kind: row.kind,
    width: row.width,
    height: row.height,
    bytes: row.bytes,
    durationMs: row.durationMs,
    blurDataUrl: row.blurDataUrl,
    title: row.title,
    createdAt: row.createdAt,
    originalName: row.originalName,
    uploaderName: row.uploaderName,
    ext: row.ext,
    tagList,
    thumb: thumbKey ? mediaUrl(row.storageKey, thumbKey) : mediaUrl(row.storageKey, "orig"),
    preview: previewKey ? mediaUrl(row.storageKey, previewKey) : null,
    loop: loopKey ? mediaUrl(row.storageKey, loopKey) : null,
  };
}

export function listPublicTags(): { name: string; slug: string; count: number }[] {
  const db = getDb();
  const approved = db.select({ id: items.id }).from(items).where(and(eq(items.status, "approved"), isNull(items.deletedAt)));
  const rows = db
    .select({ name: tags.name, slug: tags.slug, itemId: itemTags.itemId })
    .from(itemTags)
    .innerJoin(tags, eq(tags.id, itemTags.tagId))
    .where(inArray(itemTags.itemId, approved))
    .all();
  const counts = new Map<string, { name: string; slug: string; count: number }>();
  for (const r of rows) {
    const found = counts.get(r.slug) ?? { name: r.name, slug: r.slug, count: 0 };
    found.count += 1;
    counts.set(r.slug, found);
  }
  return [...counts.values()].sort((a, b) => b.count - a.count);
}

export function listPublishedCollections() {
  return getDb()
    .select()
    .from(collections)
    .where(eq(collections.isPublished, true))
    .orderBy(collections.sortIndex)
    .all();
}
