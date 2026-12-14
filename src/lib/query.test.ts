import { eq } from "drizzle-orm";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "./db/schema";
import { getDailySet } from "./play/daily";
import { COVER_SETTING_KEY, HOME_COVERS_SETTING_KEY, arePublicItems, decodeCursor, getCoverItemIds, listHomeCovers, listPickerItems, listReaderMetadata, listCollectionWall, listWall, listWallIndex, listCanvasItems, type WallQuery } from "./query";

const { items, assets, likes, visitors, tags, itemTags, collections, collectionItems, settings } = schema;
const { database } = vi.hoisted(() => ({ database: { current: null as unknown } }));
vi.mock("./db/client", () => ({ getDb: () => database.current }));

const sqlite = new Database(":memory:");
const db = drizzle(sqlite, { schema });
database.current = db;

function item(id: string, createdAt: number, overrides: Partial<typeof items.$inferInsert> = {}) {
  return {
    id, createdAt, storageKey: `key-${id}`, ext: "png", mime: "image/png", kind: "image" as const,
    bytes: 10, width: 10, height: 10, status: "approved" as const, originalName: `${id}.png`, ...overrides,
  };
}

const filler = Array.from({ length: 25 }, (_, n) => item(`filler-${n}`, 50 - n));

beforeAll(() => {
  migrate(db, { migrationsFolder: "drizzle" });
  db.insert(visitors).values({ id: "v", name: "当前访客名", createdAt: 1, lastSeenAt: 1 }).run();
  db.insert(items).values([
    item("a", 100, { title: "精选舞步", kind: "gif" }),
    item("b", 100, { uploaderVisitorId: "v" }),
    item("cover", 10),
    item("pending", 300, { status: "pending" }),
    item("deleted", 400, { deletedAt: 401 }),
    ...filler,
  ]).run();
  db.insert(assets).values({
    id: "thumb-a", itemId: "a", role: "thumb", key: "thumb.webp", width: 10, height: 10, bytes: 5, format: "webp",
  }).run();
  db.insert(likes).values({ itemId: "a", visitorId: "v", createdAt: 2 }).run();
  db.insert(tags).values([{ id: "t", name: "动作", slug: "move" }, { id: "p", name: "肖像", slug: "portrait" }]).run();
  db.insert(itemTags).values([
    { itemId: "a", tagId: "t" }, { itemId: "b", tagId: "t" }, { itemId: "pending", tagId: "t" },
    { itemId: "cover", tagId: "p" }, ...filler.map(({ id }) => ({ itemId: id, tagId: "p" })),
  ]).run();
  db.insert(collections).values([
    { id: "c", slug: "curated", title: "公开合集", isPublished: true, createdAt: 1 },
    { id: "private", slug: "private", title: "未发布", createdAt: 1 },
  ]).run();
  db.insert(collectionItems).values([
    { collectionId: "c", itemId: "b", sortIndex: 2 }, { collectionId: "c", itemId: "cover", sortIndex: 1 },
    { collectionId: "c", itemId: "a", sortIndex: 0 }, { collectionId: "c", itemId: "deleted", sortIndex: 3 },
    { collectionId: "private", itemId: "a", sortIndex: 0 },
  ]).run();
  db.insert(settings).values({ key: COVER_SETTING_KEY, value: "cover" }).run();
});

afterAll(() => sqlite.close());

const ids = (entries: { id: string }[]) => entries.map(({ id }) => id);

it("returns only public stills for the picker and ranks by likes without pinning covers", () => {
  expect(listPickerItems({ sort: "likes" })[0]).toEqual({
    id: "a", name: "精选舞步", thumb: "/media/key-a/thumb.webp", still: "/media/key-a/thumb.webp", likeCount: 1,
  });
  expect(ids(listPickerItems({ tag: "move", q: "当前访客" }))).toEqual(["b"]);
  expect(arePublicItems(["a", "b"])).toBe(true);
  expect(arePublicItems(["a", "deleted"])).toBe(false);
  expect(arePublicItems(["pending"])).toBe(false);
});

it("keeps a day's ranked daily selection when likes change and recomputes it the next day", () => {
  const day = "2026-12-14";
  const daily = getDailySet("runner", day);
  expect(daily?.set.slots[0]?.id).toBe("a");
  db.delete(likes).where(eq(likes.itemId, "a")).run();
  try {
    expect(getDailySet("runner", day)?.set).toEqual(daily?.set);
    expect(getDailySet("runner", "2026-12-15")?.set.slots[0]?.id).toBe("b");
  } finally {
    db.insert(likes).values({ itemId: "a", visitorId: "v", createdAt: 2 }).run();
  }
});

function pagedIds(filters: WallQuery, limit = 3): string[] {
  const result: string[] = [];
  let cursor = null;
  for (let pageNumber = 0; pageNumber < 40; pageNumber += 1) {
    const page = listWall({ ...filters, limit, cursor });
    result.push(...ids(page.items));
    if (!page.nextCursor) return result;
    cursor = decodeCursor(page.nextCursor);
  }
  throw new Error("wall pagination did not reach the end");
}

describe("listWallIndex", () => {
  it("returns the complete lightweight index, pinning an older public home cover once", () => {
    const index = listWallIndex();
    expect(ids(index)).toEqual(["cover", ...pagedIds({}).filter((id) => id !== "cover")]);
    expect(index.map(({ index }) => index)).toEqual(Array.from({ length: 28 }, (_, n) => n + 1));
    expect(index[0]).toEqual({ id: "cover", index: 1, createdAt: 10, name: "cover.png", kind: "image", thumb: "/media/key-cover/orig" });
    expect(index[2]).toEqual({ id: "a", index: 3, createdAt: 100, name: "精选舞步", kind: "gif", thumb: "/media/key-a/thumb.webp" });
  });

  it("shares public tag and search filters, including the current uploader name", () => {
    expect(ids(listWallIndex({ tag: "move" }))).toEqual(["b", "a"]);
    expect(ids(listWallIndex({ tag: "move", q: "  精选  " }))).toEqual(["a"]);
    expect(ids(listWallIndex({ tag: "move", q: "当前访客" }))).toEqual(["b"]);
    expect(ids(listWallIndex({ tag: "portrait" }))).toEqual(["cover", ...ids(filler)]);
    expect(ids(listWallIndex({ q: "cover" }))).toEqual(["cover"]);
    expect(listWallIndex({ tag: "unknown" })).toEqual([]);
  });

  it("matches ranked pagination, including cursor boundaries and chronological tie breaks", () => {
    const ranked = listWallIndex({ sort: "likes" });
    expect(ids(ranked)).toEqual(["cover", "a", "b", ...ids(filler)]);
    expect(ids(ranked).slice(1)).toEqual(pagedIds({ sort: "likes" }, 1).filter((id) => id !== "cover"));
    expect(ids(listWallIndex({ sort: "likes", tag: "move" }))).toEqual(["a", "b"]);
  });

  it("shares curated collection order and filters members of published collections only", () => {
    expect(ids(listWallIndex({ collectionSlug: "curated" }))).toEqual(["a", "cover", "b"]);
    expect(ids(listWallIndex({ collectionSlug: "curated" }))).toEqual(ids(listCollectionWall("curated").items));
    expect(ids(listWallIndex({ collectionSlug: "curated", tag: "move", sort: "new" }))).toEqual(["b", "a"]);
    expect(listWallIndex({ collectionSlug: "private" })).toEqual([]);
  });

  it("uses the same matching-cover rule for filtered or ranked home walls", () => {
    db.update(settings).set({ value: "a" }).run();
    try {
      expect(ids(listWallIndex({ tag: "move", sort: "new" }))).toEqual(["a", "b"]);
      expect(ids(listWallIndex({ collectionSlug: "curated" }))).toEqual(["a", "cover", "b"]);
      db.update(settings).set({ value: "b" }).run();
      expect(ids(listWallIndex({ sort: "likes", tag: "move" }))).toEqual(["b", "a"]);
      db.update(settings).set({ value: "deleted" }).run();
      expect(ids(listWallIndex()).slice(0, 2)).toEqual(["b", "a"]);
    } finally {
      db.update(settings).set({ value: "cover" }).run();
    }
  });
});


describe("opening exhibition", () => {
  function configured(value: string, run: () => void) {
    db.insert(settings).values({ key: HOME_COVERS_SETTING_KEY, value }).run();
    try { run(); } finally { db.delete(settings).where(eq(settings.key, HOME_COVERS_SETTING_KEY)).run(); }
  }

  it("pins selected public works in saved order before any regular page, without duplicates", () => {
    configured(JSON.stringify(["b", "cover", "deleted", "pending", "missing", "b", "a"]), () => {
      expect(getCoverItemIds()).toEqual(["b", "cover", "a"]);
      expect(ids(listHomeCovers({}))).toEqual(["b", "cover", "a"]);
      expect(ids(listWallIndex({ sort: "likes" }))).toEqual(["b", "cover", "a", ...ids(filler)]);
      expect(ids(listWallIndex({ tag: "move" }))).toEqual(["b", "a"]);
      expect(ids(listHomeCovers({ tag: "portrait" }))).toEqual(["cover"]);
      expect(ids(listWallIndex({ tag: "portrait" }))).toEqual(["cover", ...ids(filler)]);
      expect(ids(listHomeCovers({ q: "精选" }))).toEqual(["a"]);
      expect(ids(listWallIndex({ collectionSlug: "curated" }))).toEqual(["a", "cover", "b"]);
    });
  });

  it("falls back only for an unset value and honors an explicitly empty or now-unpublished list", () => {
    expect(getCoverItemIds()).toEqual(["cover"]);
    configured("", () => expect(getCoverItemIds()).toEqual(["cover"]));
    configured("[]", () => {
      expect(getCoverItemIds()).toEqual([]);
      expect(listHomeCovers({})).toEqual([]);
      expect(ids(listWallIndex())).toEqual(pagedIds({}));
    });
    configured('["deleted"]', () => expect(getCoverItemIds()).toEqual([]));
  });

  it("caps the configured list at six public works", () => {
    configured(JSON.stringify(ids(filler).slice(0, 7)), () => {
      expect(getCoverItemIds()).toEqual(ids(filler).slice(0, 6));
    });
  });
});


describe("reader metadata", () => {
  it("returns only public work metadata with tags, never hidden or deleted works", () => {
    expect(listReaderMetadata(["a", "deleted", "pending", "missing"])).toEqual([
      { id: "a", blurDataUrl: null, tagList: [{ name: "动作", slug: "move" }] },
    ]);
  });
});

describe("canvas items", () => {
  it("returns all matching public media in index order with visitor likes and rich metadata", () => {
    const entries = listCanvasItems({ tag: "move", sort: "likes" }, "v");
    expect(ids(entries)).toEqual(ids(listWallIndex({ tag: "move", sort: "likes" })));
    expect(entries[0]).toMatchObject({ id: "a", width: 10, height: 10, likedByMe: true, likeCount: 1, tagList: [{ name: "动作", slug: "move" }] });
    expect(ids(listCanvasItems())).toEqual(ids(listWallIndex()));
    expect(listCanvasItems({ q: "unknown-work" })).toEqual([]);
  });
});
