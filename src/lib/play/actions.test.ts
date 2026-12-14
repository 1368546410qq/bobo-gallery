import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { expect, it, vi } from "vitest";
import * as schema from "../db/schema";
import { submitGameScore } from "./actions";
import { DEFAULT_CROP, encodeSet, type PlaySet } from "./share";
import type { Db } from "../db/client";

const mocks = vi.hoisted(() => ({ db: null as Db | null, dailySet: null as PlaySet | null }));
vi.mock("../db/client", () => ({ getDb: () => mocks.db }));
vi.mock("../visitor", () => ({ getVisitor: async () => ({ id: "visitor" }) }));
vi.mock("../query", () => ({ arePublicItems: () => true }));
vi.mock("../ratelimit", () => ({ consume: () => ({ allowed: true }) }));
vi.mock("./daily", () => ({ getDailySet: () => ({ set: mocks.dailySet }) }));

it("rejects expired and substituted daily entries while accepting today's prescribed set", async () => {
  const dbFile = new Database(":memory:");
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-13T16:00:00Z"));
  try {
    const db = drizzle(dbFile, { schema });
    mocks.db = db;
    migrate(db, { migrationsFolder: "drizzle" });
    db.insert(schema.visitors).values({ id: "visitor", name: "波波访客", createdAt: 0, lastSeenAt: 0 }).run();
    const set: PlaySet = { game: "runner", slots: [{ id: "daily", crop: DEFAULT_CROP }], extras: {} };
    mocks.dailySet = set;
    const code = encodeSet(set);
    const expired = await submitGameScore("runner-daily", 20, 1000, code, "2026-12-13", true);
    expect(expired.ok).toBe(false);
    const wrongSet = encodeSet({ ...set, slots: [{ id: "other", crop: DEFAULT_CROP }] });
    expect((await submitGameScore("runner-daily", 20, 1000, wrongSet, "2026-12-14")).ok).toBe(false);
    expect(await submitGameScore("runner-daily", 20, 1000, code, "2026-12-14", true)).toMatchObject({
      ok: true, newRecord: true, board: { mine: { name: "波波访客", score: 20, assisted: true } },
    });
    expect(db.select().from(schema.gameScores).all()).toMatchObject([{ period: "2026-12-14", assisted: true }]);
    expect((await submitGameScore("ninja-timed", 0, 1000, code)).ok).toBe(false);
  } finally {
    clock.mockRestore();
    mocks.db = null;
    mocks.dailySet = null;
    dbFile.close();
  }
});
