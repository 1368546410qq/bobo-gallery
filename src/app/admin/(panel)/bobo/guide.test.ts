import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { saveBoboGuideAction } from "@/lib/admin-actions";
import { BOBO_GUIDE_SETTING, getGuideConfig, getPublicGuide, unsealGuideKey } from "@/lib/bobo-guide";
import * as schema from "@/lib/db/schema";

vi.mock("@/lib/db/client", () => ({ getDb: () => db }));
vi.mock("@/lib/auth", () => ({ getSession: async () => ({ username: "admin" }) }));
vi.mock("@/lib/env", () => ({ appSecret: () => "test-only-guide-secret" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(path); } }));

const sqlite = new Database(":memory:");
const db = drizzle(sqlite, { schema });
const { items, settings, auditLog } = schema;
beforeAll(() => migrate(db, { migrationsFolder: "drizzle" }));
afterAll(() => sqlite.close());
beforeEach(() => {
  db.delete(settings).run();
  db.delete(items).run();
  db.delete(auditLog).run();
  db.insert(items).values({ id: "work", storageKey: "picture", ext: "png", mime: "image/png",
    kind: "image", bytes: 1, width: 1, height: 1, status: "approved", originalName: "work.png", createdAt: 1 }).run();
});

async function save(fields: Record<string, string>) {
  const form = new FormData();
  form.set("model", "test-model");
  form.set("skill", "private instructions");
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  await expect(saveBoboGuideAction(form)).rejects.toThrow("/admin/bobo?saved=1");
}

it("enables new and legacy guides by default without exposing the skill, model or key", () => {
  expect(getPublicGuide()).toEqual({ configured: false, avatarUrl: null });
  db.insert(settings).values({ key: BOBO_GUIDE_SETTING, value: JSON.stringify({
    sealedKey: "existing", model: "legacy", skill: "internal",
  }) }).run();
  expect(getPublicGuide()).toEqual({ configured: true, avatarUrl: null });
});

it("preserves an encrypted key through visibility changes and keeps it out of the audit log", async () => {
  await save({ key: "test-api-key", avatarItemId: "work" });
  expect(getPublicGuide()).toBeNull();
  const sealed = getGuideConfig().sealedKey!;
  expect(unsealGuideKey(sealed)).toBe("test-api-key");
  await save({ enabled: "on", avatarItemId: "work" });
  expect(getGuideConfig().sealedKey).toBe(sealed);
  expect(getPublicGuide()).toEqual({ configured: true, avatarUrl: "/media/picture/orig" });
  await save({ enabled: "on", clearKey: "on" });
  expect(getPublicGuide()).toEqual({ configured: false, avatarUrl: null });
  const logs = JSON.stringify(db.select().from(auditLog).all());
  expect(logs).not.toContain("test-api-key");
  expect(logs).not.toContain(sealed);
  expect(logs).not.toContain("private instructions");
});

it.each([{ status: "hidden" as const }, { deletedAt: 2 }, { status: "pending" as const }])(
  "falls back when an avatar becomes unavailable and refuses to save it again (%o)", async (change) => {
    await save({ enabled: "on", avatarItemId: "work" });
    db.update(items).set(change).run();
    expect(getPublicGuide()?.avatarUrl).toBeNull();
    await save({ enabled: "on", avatarItemId: "work" });
    expect(getGuideConfig().avatarItemId).toBeNull();
  },
);
