import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const ITEM_KINDS = ["image", "gif", "video"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export const ITEM_STATUSES = ["pending", "approved", "rejected", "hidden", "failed"] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];

export const ASSET_ROLES = ["thumb", "preview", "poster", "loop", "web"] as const;
export type AssetRole = (typeof ASSET_ROLES)[number];

export const items = sqliteTable(
  "items",
  {
    id: text("id").primaryKey(),
    storageKey: text("storage_key").notNull().unique(),
    ext: text("ext").notNull(),
    mime: text("mime").notNull(),
    kind: text("kind").notNull().$type<ItemKind>(),
    bytes: integer("bytes").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    durationMs: integer("duration_ms"),
    blurDataUrl: text("blur_data_url"),
    status: text("status").notNull().$type<ItemStatus>(),
    title: text("title"),
    originalName: text("original_name").notNull(),
    uploaderName: text("uploader_name"),
    uploaderVisitorId: text("uploader_visitor_id"),
    uploaderIpHash: text("uploader_ip_hash"),
    createdAt: integer("created_at").notNull(),
    approvedAt: integer("approved_at"),
    approvedBy: text("approved_by"),
    rejectedReason: text("rejected_reason"),
    failReason: text("fail_reason"),
    deletedAt: integer("deleted_at"),
  },
  (t) => [
    index("items_status_created_idx").on(t.status, t.createdAt, t.id),
    index("items_created_idx").on(t.createdAt, t.id),
  ],
);

export const assets = sqliteTable(
  "assets",
  {
    id: text("id").primaryKey(),
    itemId: text("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    role: text("role").notNull().$type<AssetRole>(),
    key: text("key").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    bytes: integer("bytes").notNull(),
    format: text("format").notNull(),
  },
  (t) => [index("assets_item_idx").on(t.itemId)],
);

export const tags = sqliteTable(
  "tags",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull().unique(),
    slug: text("slug").notNull().unique(),
  },
  (t) => [index("tags_slug_idx").on(t.slug)],
);

export const itemTags = sqliteTable(
  "item_tags",
  {
    itemId: text("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    tagId: text("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.tagId] }), index("item_tags_tag_idx").on(t.tagId)],
);

export const collections = sqliteTable("collections", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  description: text("description"),
  coverItemId: text("cover_item_id"),
  sortIndex: integer("sort_index").notNull().default(0),
  /** The one public gate: only published collections are reachable and listed. */
  isPublished: integer("is_published", { mode: "boolean" }).notNull().default(false),
  /** Null means the admin made it; otherwise a visitor owns the curation. */
  ownerVisitorId: text("owner_visitor_id").references(() => visitors.id, { onDelete: "set null" }),
  /** True while a visitor submission waits on an admin decision. */
  pendingReview: integer("pending_review", { mode: "boolean" }).notNull().default(false),
  rejectedReason: text("rejected_reason"),
  createdAt: integer("created_at").notNull(),
});

export const collectionItems = sqliteTable(
  "collection_items",
  {
    collectionId: text("collection_id")
      .notNull()
      .references(() => collections.id, { onDelete: "cascade" }),
    itemId: text("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    sortIndex: integer("sort_index").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.collectionId, t.itemId] })],
);

export const adminUsers = sqliteTable("admin_users", {
  id: text("id").primaryKey(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull().default("admin"),
  createdAt: integer("created_at").notNull(),
});

export const auditLog = sqliteTable(
  "audit_log",
  {
    id: text("id").primaryKey(),
    action: text("action").notNull(),
    actorKind: text("actor_kind").notNull().$type<"admin" | "visitor">(),
    itemId: text("item_id"),
    ipHash: text("ip_hash"),
    ua: text("ua"),
    detail: text("detail"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("audit_created_idx").on(t.createdAt)],
);

export const rateLimits = sqliteTable("rate_limits", {
  bucket: text("bucket").primaryKey(),
  count: integer("count").notNull().default(0),
  windowStart: integer("window_start").notNull(),
  expiresAt: integer("expires_at").notNull(),
});

/**
 * A visitor is a name plus a signed cookie identity. No password, no email: it is the
 * lightest identity that can still own likes, comments and a rename request.
 */
export const visitors = sqliteTable(
  "visitors",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull().unique(),
    pendingName: text("pending_name"),
    createdAt: integer("created_at").notNull(),
    lastSeenAt: integer("last_seen_at").notNull(),
    ipHash: text("ip_hash"),
  },
  (t) => [uniqueIndex("visitors_name_idx").on(t.name)],
);

export const NAME_REQUEST_STATUSES = ["pending", "approved", "rejected"] as const;
export type NameRequestStatus = (typeof NAME_REQUEST_STATUSES)[number];

export const nameRequests = sqliteTable(
  "name_requests",
  {
    id: text("id").primaryKey(),
    visitorId: text("visitor_id")
      .notNull()
      .references(() => visitors.id, { onDelete: "cascade" }),
    fromName: text("from_name").notNull(),
    toName: text("to_name").notNull(),
    status: text("status").notNull().$type<NameRequestStatus>(),
    createdAt: integer("created_at").notNull(),
    decidedAt: integer("decided_at"),
    decidedBy: text("decided_by"),
  },
  (t) => [index("name_requests_status_idx").on(t.status, t.createdAt)],
);

export const likes = sqliteTable(
  "likes",
  {
    itemId: text("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    visitorId: text("visitor_id")
      .notNull()
      .references(() => visitors.id, { onDelete: "cascade" }),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.itemId, t.visitorId] }),
    index("likes_item_idx").on(t.itemId),
    index("likes_visitor_idx").on(t.visitorId),
  ],
);

export const comments = sqliteTable(
  "comments",
  {
    id: text("id").primaryKey(),
    itemId: text("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    visitorId: text("visitor_id")
      .notNull()
      .references(() => visitors.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: integer("created_at").notNull(),
    deletedAt: integer("deleted_at"),
    deletedBy: text("deleted_by"),
  },
  (t) => [
    index("comments_item_idx").on(t.itemId, t.createdAt),
    index("comments_visitor_idx").on(t.visitorId),
  ],
);

/** Small key/value store for site-level choices such as the hand-picked cover. */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const gameScores = sqliteTable("game_scores", {
  id: text("id").primaryKey(),
  game: text("game").notNull(),
  visitorId: text("visitor_id").notNull().references(() => visitors.id, { onDelete: "cascade" }),
  score: integer("score").notNull(),
  setHash: text("set_hash").notNull(),
  durationMs: integer("duration_ms").notNull(),
  period: text("period"),
  assisted: integer("assisted", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at").notNull(),
}, (t) => [
  index("game_scores_best_idx").on(t.game, t.visitorId, t.score, t.createdAt, t.id),
  index("game_scores_visitor_idx").on(t.visitorId, t.createdAt),
  index("game_scores_period_idx").on(t.game, t.period),
]);

