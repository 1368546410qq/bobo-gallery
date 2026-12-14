import { and, asc, desc, eq, getTableColumns, inArray, isNull, like, or, sql, type SQL } from "drizzle-orm";
import { MAX_HOME_COVERS, pinWallCovers, WALL_PAGE_SIZE } from "./wall-order";
import { getDb } from "./db/client";
import {
  assets,
  collectionItems,
  collections,
  comments,
  itemTags,
  nameRequests,
  items,
  likes,
  settings,
  tags,
  visitors,
  type AssetRole,
  type ItemKind,
} from "./db/schema";

export type Cursor = { createdAt: number; id: string; likeCount?: number };

export const encodeCursor = (c: Cursor): string =>
  `${c.createdAt}${c.likeCount === undefined ? "" : `:${c.likeCount}`}_${c.id}`;

export function decodeCursor(raw: string | null | undefined): Cursor | null {
  if (!raw) return null;
  const idx = raw.indexOf("_");
  if (idx <= 0) return null;
  const [time, rank, extra] = raw.slice(0, idx).split(":");
  if (!time || extra !== undefined) return null;
  const createdAt = Number(time);
  const id = raw.slice(idx + 1);
  if (!Number.isFinite(createdAt) || !id) return null;
  if (rank === undefined) return { createdAt, id };
  const likeCount = Number(rank);
  if (!rank || !Number.isSafeInteger(likeCount) || likeCount < 0) return null;
  return { createdAt, id, likeCount };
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
  originalName: string;
  createdAt: number;
  uploaderName: string | null;
  thumb: string;
  preview: string | null;
  loop: string | null;
  likeCount: number;
  likedByMe: boolean;
  commentCount: number;
  tagList: { name: string; slug: string }[];
};

export type WallSort = "new" | "likes";

export type WallFilters = {
  tag?: string | null;
  kind?: ItemKind | null;
  collectionSlug?: string | null;
  sort?: WallSort;
  q?: string | null;
};

export type WallQuery = WallFilters & {
  cursor?: Cursor | null;
  limit?: number;
  viewerId?: string | null;
};

export type WallPage = { items: WallItem[]; nextCursor: string | null };

type ItemRow = typeof items.$inferSelect;

export type WallIndexItem = {
  id: string;
  index: number;
  createdAt: number;
  name: string;
  kind: ItemKind;
  thumb: string;
};

const wallLikeCount = sql<number>`(select count(*) from ${likes} where ${likes.itemId} = ${items}.${sql.identifier(items.id.name)})`;

/** Free-text search over the only things we actually have: tags, people, filenames. */
function searchCondition(q: string): SQL {
  // % and _ stay wildcards on purpose: this searches names and filenames, not money.
  const pattern = `%${q}%`;
  const tagged = getDb()
    .select({ itemId: itemTags.itemId })
    .from(itemTags)
    .innerJoin(tags, eq(tags.id, itemTags.tagId))
    .where(or(like(tags.name, pattern), like(tags.slug, pattern)));
  const uploader = getDb()
    .select({ itemId: items.id })
    .from(items)
    .innerJoin(visitors, eq(visitors.id, items.uploaderVisitorId))
    .where(like(visitors.name, pattern));
  return or(
    like(items.title, pattern),
    like(items.originalName, pattern),
    like(items.uploaderName, pattern),
    inArray(items.id, tagged),
    inArray(items.id, uploader),
  )!;
}

function publicConditions(q: WallFilters): SQL {
  const parts: SQL[] = [eq(items.status, "approved"), isNull(items.deletedAt)];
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
  if (q.q && q.q.trim().length > 0) parts.push(searchCondition(q.q.trim()));
  return and(...parts)!;
}

function wallCursorCondition(q: WallQuery): SQL | undefined {
  const cursor = q.cursor;
  if (!cursor) return undefined;
  if (q.sort === "likes" && cursor.likeCount !== undefined) {
    return sql`(${wallLikeCount}, ${items.createdAt}, ${items.id}) < (${cursor.likeCount}, ${cursor.createdAt}, ${cursor.id})`;
  }
  return sql`(${items.createdAt}, ${items.id}) < (${cursor.createdAt}, ${cursor.id})`;
}

function wallOrder(q: WallFilters, curated = false): SQL[] {
  if (curated) {
    const collectionPosition = sql`(select ${collectionItems.sortIndex} from ${collectionItems}
      inner join ${collections} on ${collections.id} = ${collectionItems.collectionId}
      where ${collectionItems.itemId} = ${items.id} and ${collections.slug} = ${q.collectionSlug})`;
    return [asc(collectionPosition), asc(items.id)];
  }
  const chronological = [desc(items.createdAt), desc(items.id)];
  return q.sort === "likes" ? [desc(wallLikeCount), ...chronological] : chronological;
}

function itemThumb(storageKey: string, thumbKey: string | null | undefined): string {
  return mediaUrl(storageKey, thumbKey || "orig");
}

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

type SocialStats = {
  likeCount: Map<string, number>;
  likedByMe: Set<string>;
  commentCount: Map<string, number>;
  tags: Map<string, { name: string; slug: string }[]>;
  uploaderByVisitor: Map<string, string>;
};

function loadItemTags(ids: string[]) {
  const tagMap = new Map<string, { name: string; slug: string }[]>();
  if (!ids.length) return tagMap;
  for (const row of getDb()
    .select({ itemId: itemTags.itemId, name: tags.name, slug: tags.slug })
    .from(itemTags)
    .innerJoin(tags, eq(tags.id, itemTags.tagId))
    .where(inArray(itemTags.itemId, ids))
    .all()) {
    const list = tagMap.get(row.itemId) ?? [];
    list.push({ name: row.name, slug: row.slug });
    tagMap.set(row.itemId, list);
  }

  return tagMap;
}

export type ReaderMetadata = Pick<WallItem, "id" | "blurDataUrl" | "tagList">;

export function listReaderMetadata(ids: string[]): ReaderMetadata[] {
  if (!ids.length) return [];
  const rows = getDb().select({ id: items.id, blurDataUrl: items.blurDataUrl }).from(items)
    .where(and(publicConditions({}), inArray(items.id, ids))).all();
  const tagsByItem = loadItemTags(rows.map(({ id }) => id));
  return rows.map((row) => ({ ...row, tagList: tagsByItem.get(row.id) ?? [] }));
}

function loadSocialStats(rows: ItemRow[], viewerId: string | null | undefined): SocialStats {
  const db = getDb();
  const ids = rows.map((r) => r.id);
  const likeCount = new Map<string, number>();
  const likedByMe = new Set<string>();
  const commentCount = new Map<string, number>();
  const tagMap = loadItemTags(ids);
  const uploaderByVisitor = new Map<string, string>();
  if (ids.length === 0) return { likeCount, likedByMe, commentCount, tags: tagMap, uploaderByVisitor };

  for (const row of db
    .select({ itemId: likes.itemId, total: sql<number>`count(*)` })
    .from(likes)
    .where(inArray(likes.itemId, ids))
    .groupBy(likes.itemId)
    .all()) {
    likeCount.set(row.itemId, Number(row.total));
  }

  if (viewerId) {
    for (const row of db
      .select({ itemId: likes.itemId })
      .from(likes)
      .where(and(eq(likes.visitorId, viewerId), inArray(likes.itemId, ids)))
      .all()) {
      likedByMe.add(row.itemId);
    }
  }

  for (const row of db
    .select({ itemId: comments.itemId, total: sql<number>`count(*)` })
    .from(comments)
    .where(and(inArray(comments.itemId, ids), isNull(comments.deletedAt)))
    .groupBy(comments.itemId)
    .all()) {
    commentCount.set(row.itemId, Number(row.total));
  }

  const visitorIds = [...new Set(rows.map((r) => r.uploaderVisitorId).filter((v): v is string => Boolean(v)))];
  if (visitorIds.length > 0) {
    for (const row of db
      .select({ id: visitors.id, name: visitors.name })
      .from(visitors)
      .where(inArray(visitors.id, visitorIds))
      .all()) {
      uploaderByVisitor.set(row.id, row.name);
    }
  }

  return { likeCount, likedByMe, commentCount, tags: tagMap, uploaderByVisitor };
}

/**
 * `rich` is only true for the detail view. Wall pages ship hundreds of items, and the
 * inline blur placeholders plus tag lists dominate the gzipped payload on a relayed
 * link — so the list view drops them and lets the CSS background stand in.
 */
function toWallItems(
  rows: ItemRow[],
  byItem: Map<string, Map<AssetRole, string>>,
  stats: SocialStats,
  rich = false,
): WallItem[] {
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
      originalName: r.originalName,
      createdAt: r.createdAt,
      uploaderName: r.uploaderVisitorId
        ? (stats.uploaderByVisitor.get(r.uploaderVisitorId) ?? r.uploaderName)
        : r.uploaderName,
      thumb: itemThumb(r.storageKey, thumbKey),
      preview: previewKey ? mediaUrl(r.storageKey, previewKey) : null,
      loop: loopKey ? mediaUrl(r.storageKey, loopKey) : null,
      likeCount: stats.likeCount.get(r.id) ?? 0,
      likedByMe: stats.likedByMe.has(r.id),
      commentCount: stats.commentCount.get(r.id) ?? 0,
      tagList: rich ? (stats.tags.get(r.id) ?? []) : [],
    };
  });
}

/** Published collection members follow the curator's order. */
export function listCollectionWall(slug: string, viewerId?: string | null): WallPage {
  const filters = { collectionSlug: slug };
  const rows = getDb().select().from(items)
    .where(publicConditions(filters)).orderBy(...wallOrder(filters, true)).all();
  // SQLite limits the number of bound parameters in the lookup queries.
  const wallItems: WallItem[] = [];
  for (let offset = 0; offset < rows.length; offset += 300) {
    const batch = rows.slice(offset, offset + 300);
    wallItems.push(...toWallItems(batch, loadAssetMap(batch), loadSocialStats(batch, viewerId)));
  }
  return { items: wallItems, nextCursor: null };
}

/** Cursor pagination in newest-first or most-liked order. */
export function listWall(q: WallQuery = {}): WallPage {
  const limit = Math.min(Math.max(q.limit ?? 48, 1), 96);
  const rows = getDb().select({
    ...getTableColumns(items),
    rank: q.sort === "likes" ? wallLikeCount : sql<null>`null`,
  }).from(items).where(and(publicConditions(q), wallCursorCondition(q)))
    .orderBy(...wallOrder(q)).limit(limit + 1).all();

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const mapped = toWallItems(pageRows, loadAssetMap(pageRows), loadSocialStats(pageRows, q.viewerId));
  const last = pageRows.at(-1);
  return {
    items: mapped,
    nextCursor: hasMore && last
      ? encodeCursor({ createdAt: last.createdAt, id: last.id, ...(last.rank !== null ? { likeCount: last.rank } : {}) })
      : null,
  };
}

/** All matching opening works are available on the first wall render, regardless of their page. */
export function listHomeCovers(filters: WallFilters, viewerId?: string | null): WallItem[] {
  if (filters.collectionSlug) return [];
  const ids = readConfiguredCoverIds();
  if (!ids.length) return [];
  const rows = getDb().select().from(items)
    .where(and(publicConditions(filters), inArray(items.id, ids))).all();
  const ordered = pinWallCovers(rows, ids);
  return toWallItems(ordered, loadAssetMap(ordered), loadSocialStats(ordered, viewerId), true);
}

const indexAssetKey = (role: AssetRole) => sql<string | null>`(select ${assets.key} from ${assets}
  where ${assets.itemId} = ${items}.${sql.identifier(items.id.name)} and ${assets.role} = ${role}
  order by assets.rowid desc limit 1)`;

const wallIndexFields = {
    id: items.id,
    createdAt: items.createdAt,
    name: sql<string>`coalesce(${items.title}, ${items.originalName})`,
    kind: items.kind,
    storageKey: items.storageKey,
    thumbKey: indexAssetKey("thumb"),
};

export function listWallIndex(filters: WallFilters = {}): WallIndexItem[] {
  const { collectionSlug, tag, q, sort, kind } = filters;
  // A standalone collection has its own curated order. Combined filters use the API wall order.
  const curated = Boolean(collectionSlug && !tag && !q?.trim() && sort !== "likes" && !kind);
  const rows = getDb().select(wallIndexFields).from(items)
    .where(publicConditions(filters)).orderBy(...wallOrder(filters, curated)).all();
  const coverIds = collectionSlug ? [] : readConfiguredCoverIds();
  return pinWallCovers(rows, coverIds).map(({ id, createdAt, name, kind, storageKey, thumbKey }, position) => ({
    id, index: position + 1, createdAt, name, kind, thumb: itemThumb(storageKey, thumbKey),
  }));
}

export type PickerItem = Pick<WallIndexItem, "id" | "name"> & {
  thumb: string | null;
  still: string | null;
  likeCount: number;
};

/** Picker ranking intentionally does not pin covers. Never fall back to a moving original. */
export function listPickerItems(filters: WallFilters = {}, options?: { ids?: string[]; limit?: number }): PickerItem[] {
  const { id, name, kind, storageKey, thumbKey } = wallIndexFields;
  const query = getDb().select({ id, name, kind, storageKey, thumbKey,
    previewKey: indexAssetKey("preview"), posterKey: indexAssetKey("poster"), likeCount: wallLikeCount,
  }).from(items).where(and(publicConditions(filters), options?.ids && inArray(id, options.ids))).orderBy(...wallOrder(filters));
  return (options?.limit === undefined ? query : query.limit(options.limit)).all()
    .map((row) => {
      const still = row.kind === "image" ? row.previewKey || row.thumbKey || "orig" : row.posterKey || row.thumbKey;
      return { id: row.id, name: row.name, likeCount: row.likeCount,
        still: still ? mediaUrl(row.storageKey, still) : null,
        thumb: row.thumbKey ? mediaUrl(row.storageKey, row.thumbKey) : still ? mediaUrl(row.storageKey, still) : null,
      };
    });
}

export function arePublicItems(ids: string[]): boolean {
  return ids.length > 0 && getDb().select({ id: items.id }).from(items)
    .where(and(publicConditions({}), inArray(items.id, ids))).all().length === ids.length;
}

/** Canvas requests full media once, while the ordinary index keeps its small payload. */
export function listCanvasItems(filters: WallFilters = {}, viewerId?: string | null): WallItem[] {
  const curated = Boolean(filters.collectionSlug && !filters.tag && !filters.q?.trim() && filters.sort !== "likes" && !filters.kind);
  const rows = getDb().select().from(items).where(publicConditions(filters)).orderBy(...wallOrder(filters, curated)).all();
  const ordered = pinWallCovers(rows, filters.collectionSlug ? [] : readConfiguredCoverIds());
  const result: WallItem[] = [];
  for (let offset = 0; offset < ordered.length; offset += 300) {
    const batch = ordered.slice(offset, offset + 300);
    result.push(...toWallItems(batch, loadAssetMap(batch), loadSocialStats(batch, viewerId), true));
  }
  return result;
}

export function countPublicItems(): number {
  return getDb().select().from(items).where(and(eq(items.status, "approved"), isNull(items.deletedAt))).all()
    .length;
}

export type ItemDetail = WallItem & {
  originalName: string;
  ext: string;
};

export function getItemDetail(id: string, viewerId?: string | null): ItemDetail | null {
  const row = getDb().select().from(items).where(eq(items.id, id)).get();
  if (!row || row.status !== "approved" || row.deletedAt !== null) return null;
  const [item] = toWallItems([row], loadAssetMap([row]), loadSocialStats([row], viewerId), true);
  if (!item) return null;
  return { ...item, originalName: row.originalName, ext: row.ext };
}

export type CommentRow = { id: string; body: string; createdAt: number; authorName: string };

export function listComments(itemId: string): CommentRow[] {
  return getDb()
    .select({
      id: comments.id,
      body: comments.body,
      createdAt: comments.createdAt,
      authorName: visitors.name,
    })
    .from(comments)
    .innerJoin(visitors, eq(visitors.id, comments.visitorId))
    .where(and(eq(comments.itemId, itemId), isNull(comments.deletedAt)))
    .orderBy(desc(comments.createdAt))
    .all();
}

export const COVER_SETTING_KEY = "cover_item_id";
export const HOME_COVERS_SETTING_KEY = "home_cover_item_ids";

function readConfiguredCoverIds(): string[] {
  const db = getDb();
  const value = db.select({ value: settings.value }).from(settings)
    .where(eq(settings.key, HOME_COVERS_SETTING_KEY)).get()?.value.trim();
  if (!value) {
    const legacy = db.select({ value: settings.value }).from(settings)
      .where(eq(settings.key, COVER_SETTING_KEY)).get()?.value;
    return legacy ? [legacy] : [];
  }
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((id): id is string => typeof id === "string" && id.length > 0))]
      .slice(0, MAX_HOME_COVERS);
  } catch {
    return [];
  }
}

/** An explicit [] disables the show; unpublished or deleted entries never become covers. */
export function getCoverItemIds(): string[] {
  const ids = readConfiguredCoverIds();
  if (!ids.length) return [];
  const rows = getDb().select({ id: items.id }).from(items)
    .where(and(publicConditions({}), inArray(items.id, ids))).all();
  const publicIds = new Set(rows.map(({ id }) => id));
  return ids.filter((id) => publicIds.has(id));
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

export type PendingNameRow = {
  id: string;
  visitorId: string;
  fromName: string;
  toName: string;
  createdAt: number;
};

/** Rename requests waiting on an admin, oldest first so the queue drains in order. */
export function listPendingNameRequests(): PendingNameRow[] {
  return getDb()
    .select({
      id: nameRequests.id,
      visitorId: nameRequests.visitorId,
      fromName: nameRequests.fromName,
      toName: nameRequests.toName,
      createdAt: nameRequests.createdAt,
    })
    .from(nameRequests)
    .where(eq(nameRequests.status, "pending"))
    .orderBy(nameRequests.createdAt)
    .all();
}

export function countPendingNameRequests(): number {
  return getDb().select().from(nameRequests).where(eq(nameRequests.status, "pending")).all().length;
}

export type AdminCommentRow = {
  id: string;
  itemId: string;
  body: string;
  createdAt: number;
  authorName: string;
};

export function listRecentComments(limit = 200): AdminCommentRow[] {
  return getDb()
    .select({
      id: comments.id,
      itemId: comments.itemId,
      body: comments.body,
      createdAt: comments.createdAt,
      authorName: visitors.name,
    })
    .from(comments)
    .innerJoin(visitors, eq(visitors.id, comments.visitorId))
    .where(isNull(comments.deletedAt))
    .orderBy(desc(comments.createdAt))
    .limit(limit)
    .all();
}

export type OwnedCollection = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  isPublished: boolean;
  pendingReview: boolean;
  rejectedReason: string | null;
  createdAt: number;
  itemCount: number;
};

/** Everything this visitor created, whatever its review state. */
export function listOwnedCollections(visitorId: string): OwnedCollection[] {
  const db = getDb();
  return db
    .select()
    .from(collections)
    .where(eq(collections.ownerVisitorId, visitorId))
    .orderBy(desc(collections.createdAt))
    .all()
    .map((row) => {
      const itemCount = db
        .select({ itemId: collectionItems.itemId })
        .from(collectionItems)
        .where(eq(collectionItems.collectionId, row.id))
        .all().length;
      return {
        id: row.id,
        slug: row.slug,
        title: row.title,
        description: row.description,
        isPublished: row.isPublished,
        pendingReview: row.pendingReview,
        rejectedReason: row.rejectedReason,
        createdAt: row.createdAt,
        itemCount,
      };
    });
}

export type CollectionReviewRow = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  createdAt: number;
  ownerName: string;
  itemCount: number;
};

/** Admin queue: visitor submissions still waiting for a decision. */
export function listCollectionsAwaitingReview(): CollectionReviewRow[] {
  const db = getDb();
  return db
    .select({
      id: collections.id,
      slug: collections.slug,
      title: collections.title,
      description: collections.description,
      createdAt: collections.createdAt,
      ownerName: visitors.name,
      itemCount: sql<number>`(select count(*) from ${collectionItems} where ${collectionItems.collectionId} = ${collections.id})`,
    })
    .from(collections)
    .innerJoin(visitors, eq(visitors.id, collections.ownerVisitorId))
    .where(eq(collections.pendingReview, true))
    .orderBy(collections.createdAt)
    .all()
    .map((row) => ({ ...row, itemCount: Number(row.itemCount) }));
}

export function countCollectionsAwaitingReview(): number {
  return getDb().select().from(collections).where(eq(collections.pendingReview, true)).all().length;
}

export type VisitorRow = {
  id: string;
  name: string;
  pendingName: string | null;
  createdAt: number;
  lastSeenAt: number;
  uploads: number;
  likes: number;
  comments: number;
};

/** Staff view of everyone who ever claimed a name, with what they left behind. */
export function listVisitors(): VisitorRow[] {
  const db = getDb();
  return db
    .select()
    .from(visitors)
    .orderBy(desc(visitors.createdAt))
    .all()
    .map((row) => {
      return {
        id: row.id,
        name: row.name,
        pendingName: row.pendingName,
        createdAt: row.createdAt,
        lastSeenAt: row.lastSeenAt,
        uploads: db.select().from(items).where(eq(items.uploaderVisitorId, row.id)).all().length,
        likes: db.select().from(likes).where(eq(likes.visitorId, row.id)).all().length,
        comments: db.select().from(comments).where(eq(comments.visitorId, row.id)).all().length,
      };
    });
}

export function listPublishedCollections() {
  return getDb()
    .select()
    .from(collections)
    .where(eq(collections.isPublished, true))
    .orderBy(collections.sortIndex)
    .all();
}
