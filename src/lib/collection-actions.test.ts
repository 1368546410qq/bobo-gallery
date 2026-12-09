import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ token: undefined as string | undefined }));
const redirects = vi.hoisted(() => ({ urls: [] as string[], reset() { this.urls.length = 0; } }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (session.token ? { name, value: session.token } : undefined),
    set: () => {},
    delete: () => {},
  }),
}));

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    redirects.urls.push(url);
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

type Actions = typeof import("./collection-actions");
type Db = ReturnType<typeof import("./db/client").getDb>;

let actions: Actions;
let db: Db;

async function signedToken(subject: string): Promise<string> {
  const { SignJWT } = await import("jose");
  const { appSecret } = await import("./env");
  return new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(appSecret()));
}

/** The action ends in redirect(); swallow that sentinel and hand back the target URL. */
async function create(fields: Record<string, string>): Promise<string> {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) formData.set(key, value);
  redirects.reset();
  try {
    await actions.createCollectionAction(formData);
  } catch (error) {
    if (!(error instanceof Error) || !error.message.startsWith("NEXT_REDIRECT:")) throw error;
  }
  return redirects.urls.at(-1) ?? "";
}

async function storedSlug(title: string): Promise<string> {
  const { eq } = await import("drizzle-orm");
  const { collections } = await import("./db/schema");
  const row = db.select().from(collections).where(eq(collections.title, title)).get();
  if (!row) throw new Error(`no collection titled ${title}`);
  return row.slug;
}

beforeAll(async () => {
  process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), "bobo-collection-test-"));
  process.env.APP_SECRET = "vitest-secret-vitest-secret-vitest-secret-03";

  const { getDb } = await import("./db/client");
  const { migrate } = await import("drizzle-orm/better-sqlite3/migrator");
  migrate(getDb(), { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
  db = getDb();

  session.token = await signedToken("admin");
  actions = await import("./collection-actions");
});

describe("collection slug generation", () => {
  it("derives a dashed slug from an English title", async () => {
    const target = await create({ title: "Summer Picks 2026", description: "", sortIndex: "0" });
    expect(decodeURIComponent(target)).toContain("/c/summer-picks-2026");
    expect(await storedSlug("Summer Picks 2026")).toBe("summer-picks-2026");
  });

  it("keeps Chinese characters instead of collapsing to an empty slug", async () => {
    await create({ title: "夏日 限定", sortIndex: "1" });
    expect(await storedSlug("夏日 限定")).toBe("夏日-限定");
  });

  it("suffixes a colliding slug instead of overwriting it", async () => {
    await create({ title: "重复合集", sortIndex: "2" });
    const second = await create({ title: "重复合集", sortIndex: "3" });
    expect(decodeURIComponent(second)).toContain("/c/重复合集-2");

    const { eq } = await import("drizzle-orm");
    const { collections } = await import("./db/schema");
    const rows = db.select().from(collections).where(eq(collections.title, "重复合集")).all();
    expect(rows.map((row) => row.slug).sort()).toEqual(["重复合集", "重复合集-2"]);
  });

  it("honours an explicit slug and strips punctuation", async () => {
    await create({ title: "手写路径", slug: "  My Picks!! ", sortIndex: "4" });
    expect(await storedSlug("手写路径")).toBe("my-picks");
  });
});