import { and, desc, eq, inArray, isNull, like, lt, or, sql, type SQL } from "drizzle-orm";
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

export type WallQuery = {
  cursor?: Cursor | null;
  limit?: number;
  tag?: string | null;
  kind?: ItemKind | null;
  collectionSlug?: string | null;
  sort?: WallSort;
  q?: string | null;
  viewerId?: string | null;
};

export type WallPage = { items: WallItem[]; nextCursor: string | null };

type ItemRow = typeof items.$inferSelect;

const LIKES_WALL_CAP = 200;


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

function publicConditions(q: WallQuery): SQL {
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
  if (q.cursor) {
    parts.push(
      sql`(${items.createdAt} < ${q.cursor.createdAt} OR (${items.createdAt} = ${q.cursor.createdAt} AND ${items.id} < ${q.cursor.id}))`,
    );
  }
  return and(...parts)!;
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

function loadSocialStats(rows: ItemRow[], viewerId: string | null | undefined): SocialStats {
  const db = getDb();
  const ids = rows.map((r) => r.id);
  const likeCount = new Map<string, number>();
  const likedByMe = new Set<string>();
  const commentCount = new Map<string, number>();
  const tagMap = new Map<string, { name: string; slug: string }[]>();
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

  for (const row of db
    .select({ itemId: itemTags.itemId, name: tags.name, slug: tags.slug })
    .from(itemTags)
    .innerJoin(tags, eq(tags.id, itemTags.tagId))
    .where(inArray(itemTags.itemId, ids))
    .all()) {
    const list = tagMap.get(row.itemId) ?? [];
    list.push({ name: row.name, slug: row.slug });
    tagMap.set(row.itemId, list);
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
      blurDataUrl: rich ? r.blurDataUrl : null,
      title: r.title,
      originalName: r.originalName,
      createdAt: r.createdAt,
      uploaderName: r.uploaderVisitorId
        ? (stats.uploaderByVisitor.get(r.uploaderVisitorId) ?? r.uploaderName)
        : r.uploaderName,
      thumb: thumbKey ? mediaUrl(r.storageKey, thumbKey) : mediaUrl(r.storageKey, "orig"),
      preview: previewKey ? mediaUrl(r.storageKey, previewKey) : null,
      loop: loopKey ? mediaUrl(r.storageKey, loopKey) : null,
      likeCount: stats.likeCount.get(r.id) ?? 0,
      likedByMe: stats.likedByMe.has(r.id),
      commentCount: stats.commentCount.get(r.id) ?? 0,
      tagList: rich ? (stats.tags.get(r.id) ?? []) : [],
    };
  });
}

function paginate(rows: ItemRow[], limit: number, viewerId: string | null | undefined): WallPage {
  const mapped = toWallItems(rows, loadAssetMap(rows), loadSocialStats(rows, viewerId));
  return { items: mapped, nextCursor: null };
}

const COLLECTION_WALL_CAP = 300;

/**
 * Curated order for a published collection: collectionItems.sortIndex, not the clock.
 * Returns every member at once (collections are hand-curated sets, so there is no cursor).
 */
export function listCollectionWall(slug: string, viewerId?: string | null): WallPage {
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

  return paginate(orderedRows, COLLECTION_WALL_CAP, viewerId);
}

/** Newest-first cursor pagination, or a most-liked leaderboard when sort=likes. */
export function listWall(q: WallQuery = {}): WallPage {
  const limit = Math.min(Math.max(q.limit ?? 48, 1), 96);
  const db = getDb();

  if (q.sort === "likes") {
    const ranked = db
      .select({ id: items.id, total: sql<number>`count(${likes.visitorId})` })
      .from(items)
      .leftJoin(likes, eq(likes.itemId, items.id))
      .where(publicConditions(q))
      .groupBy(items.id)
      .orderBy(desc(sql`count(${likes.visitorId})`), desc(items.createdAt), desc(items.id))
      .limit(Math.min(limit, LIKES_WALL_CAP))
      .all();
    const ids = ranked.map((row) => row.id);
    if (ids.length === 0) return { items: [], nextCursor: null };
    const found = db.select().from(items).where(inArray(items.id, ids)).all();
    const byId = new Map(found.map((row) => [row.id, row]));
    const ordered = ids.map((id) => byId.get(id)).filter((row): row is ItemRow => row !== undefined);
    return paginate(ordered, limit, q.viewerId);
  }

  const rows = db
    .select()
    .from(items)
    .where(publicConditions(q))
    .orderBy(desc(items.createdAt), desc(items.id))
    .limit(limit + 1)
    .all();

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const mapped = toWallItems(pageRows, loadAssetMap(pageRows), loadSocialStats(pageRows, q.viewerId));
  const last = pageRows.at(-1);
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

/** A hand-picked cover wins; otherwise the newest approved item leads the wall. */
export function getCoverItemId(): string | null {
  const row = getDb().select().from(settings).where(eq(settings.key, COVER_SETTING_KEY)).get();
  return row?.value ?? null;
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
