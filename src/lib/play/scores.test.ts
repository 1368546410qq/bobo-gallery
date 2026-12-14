import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { expect, it, vi } from "vitest";
import * as schema from "../db/schema";
import { getLeaderboard } from "./scores";

vi.mock("../db/client", () => ({ getDb: () => { throw new Error("Use the in-memory test database"); } }));

it("ranks 20 unique best scores, breaks ties by first achievement and reports the viewer below the cut", () => {
  const sqlite = new Database(":memory:");
  try {
    const db = drizzle(sqlite, { schema });
    migrate(db, { migrationsFolder: "drizzle" });
    const people = Array.from({ length: 22 }, (_, i) => ({ id: `v${i}`, name: `访客 ${i}`, createdAt: i, lastSeenAt: i }));
    db.insert(schema.visitors).values(people).run();
    const base = { game: "g1-test", setHash: "fixture", durationMs: 5000 };
    db.insert(schema.gameScores).values([
      ...people.map(({ id, createdAt }) => ({ ...base, id: `s${id}`, visitorId: id, score: 100 - createdAt, createdAt })),
      { ...base, id: "lower", visitorId: "v0", score: 1, createdAt: 23 },
      { ...base, id: "tie", visitorId: "v1", score: 100, createdAt: 24 },
      { ...base, id: "other", game: "merge", visitorId: "v21", score: 990, createdAt: 25 },
      { ...base, id: "daily", game: "merge-daily", period: "2026-12-14", assisted: true, visitorId: "v21", score: 10, createdAt: 26 },
      { ...base, id: "yesterday", game: "merge-daily", period: "2026-12-13", visitorId: "v21", score: 80, createdAt: 27 },
    ]).run();
    const board = getLeaderboard("g1-test", "v21", db);
    expect(board.top).toHaveLength(20);
    expect(board.top.slice(0, 2)).toEqual([
      { rank: 1, name: "访客 0", score: 100 },
      { rank: 2, name: "访客 1", score: 100 },
    ]);
    expect(board.mine).toEqual({ rank: 22, name: "访客 21", score: 79 });
    expect(getLeaderboard("merge", null, db).top).toEqual([{ rank: 1, name: "访客 21", score: 990 }]);
    expect(getLeaderboard("merge-daily", null, db, "2026-12-14").top).toEqual([{ rank: 1, name: "访客 21", score: 10, assisted: true }]);
  } finally {
    sqlite.close();
  }
});
