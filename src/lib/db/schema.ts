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
  isPublished: integer("is_published", { mode: "boolean" }).notNull().default(false),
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
