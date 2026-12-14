import { mkdtempSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

type GuardModule = typeof import("../../../lib/upload-guard");

let PUT: (req: Request) => Promise<Response>;
let guard: GuardModule;
let dataDir = "";
let tmpDir = "";

function streamOf(chunk: Uint8Array, count: number): ReadableStream<Uint8Array> {
  let sent = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent >= count) {
        controller.close();
        return;
      }
      sent += 1;
      controller.enqueue(chunk);
    },
  });
}

function putRequest(body: BodyInit, headers: Record<string, string>, duplex?: "half"): Request {
  const init: RequestInit & { duplex?: "half" } = {
    method: "PUT",
    headers: { "content-type": "application/octet-stream", ...headers },
    body,
  };
  if (duplex) init.duplex = duplex;
  return new Request("http://localhost/api/upload", init);
}

beforeAll(async () => {
  dataDir = mkdtempSync(path.join(os.tmpdir(), "bobo-upload-test-"));
  tmpDir = path.join(dataDir, "tmp");
  process.env.DATA_DIR = dataDir;
  process.env.MAX_UPLOAD_MB = "1";
  process.env.DAILY_UPLOAD_QUOTA_MB = "512";
  process.env.APP_SECRET = "vitest-secret-vitest-secret-vitest-secret-01";

  const { getDb } = await import("../../../lib/db/client");
  const { migrate } = await import("drizzle-orm/better-sqlite3/migrator");
  migrate(getDb(), { migrationsFolder: path.resolve(process.cwd(), "drizzle") });

  guard = await import("../../../lib/upload-guard");
  ({ PUT } = await import("./route"));
});

describe("PUT /api/upload", () => {
  it("aborts a file larger than MAX_UPLOAD_MB and leaves no temp file", async () => {
    const chunk = new Uint8Array(64 * 1024);
    chunk.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const res = await PUT(
      putRequest(streamOf(chunk, 24), {
        "x-file-name": encodeURIComponent("大文件.png"),
        "x-forwarded-for": "10.1.0.1",
      }, "half"),
    );
    const payload = (await res.json()) as { ok: boolean; error: string };
    expect(res.status).toBe(413);
    expect(payload.ok).toBe(false);
    expect(payload.error).toContain("上限");
    expect(readdirSync(tmpDir)).toHaveLength(0);
  });

  it("rejects svg payloads by magic bytes", async () => {
    const svg = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="10" height="10"/></svg>',
    );
    const res = await PUT(
      putRequest(svg, { "x-file-name": encodeURIComponent("伪装.png"), "x-forwarded-for": "10.1.0.2" }),
    );
    const payload = (await res.json()) as { ok: boolean; error: string };
    expect(res.status).toBe(400);
    expect(payload.ok).toBe(false);
    expect(payload.error).toContain("不支持的文件类型");
    expect(readdirSync(tmpDir)).toHaveLength(0);
  });

  it("stores a real upload as pending, with a hashed IP only", async () => {
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );
    const ip = "203.0.113.7";
    const res = await PUT(
      putRequest(new Uint8Array(png), {
        "x-file-name": encodeURIComponent("测试图.png"),
        "x-uploader-name": encodeURIComponent("阿波"),
        "x-forwarded-for": ip,
      }),
    );
    const payload = (await res.json()) as { ok: boolean; itemId: string; deduped: boolean };
    expect(res.status).toBe(200);
    expect(payload.ok).toBe(true);

    const { getDb } = await import("../../../lib/db/client");
    const { items } = await import("../../../lib/db/schema");
    const { eq } = await import("drizzle-orm");
    const row = getDb().select().from(items).where(eq(items.id, payload.itemId)).get();
    expect(row?.status).toBe("pending");
    expect(row?.originalName).toBe("测试图.png");
    expect(row?.uploaderName).toBe("阿波");
    expect(row?.uploaderIpHash).toBe(guard.hashIp(ip));
    expect(row?.uploaderIpHash ?? "").not.toContain(ip);
  });

  it("rejects html payloads by magic bytes", async () => {
    const html = new TextEncoder().encode("<html><body><script>alert(1)</script></body></html>");
    const res = await PUT(
      putRequest(html, { "x-file-name": encodeURIComponent("假货.jpg"), "x-forwarded-for": "10.1.0.3" }),
    );
    const payload = (await res.json()) as { ok: boolean; error: string };
    expect(res.status).toBe(400);
    expect(payload.error).toContain("不支持的文件类型");
    expect(readdirSync(tmpDir)).toHaveLength(0);
  });

  it("uses the named visitor from a signed cookie as the upload credit", async () => {
    const { SignJWT } = await import("jose");
    const { default: sharp } = await import("sharp");
    const { getDb } = await import("../../../lib/db/client");
    const { visitors, items } = await import("../../../lib/db/schema");
    const { eq } = await import("drizzle-orm");
    const { appSecret } = await import("../../../lib/env");
    const id = "vis_upload_test";
    getDb().insert(visitors).values({ id, name: "署名访客", createdAt: 1, lastSeenAt: 1 }).run();
    const token = await new SignJWT({ kind: "visitor" }).setProtectedHeader({ alg: "HS256" })
      .setSubject(id).setExpirationTime("1h").sign(new TextEncoder().encode(appSecret()));
    const png = await sharp({ create: { width: 12, height: 10, channels: 3, background: "#ab429c" } }).png().toBuffer();
    const response = await PUT(putRequest(new Uint8Array(png), {
      "x-file-name": "signed.png", "x-uploader-name": "ignored", cookie: "test=1; bobo_visitor=" + token,
    }));
    expect(response.status).toBe(200);
    const { itemId } = await response.json();
    expect(getDb().select().from(items).where(eq(items.id, itemId)).get()).toMatchObject({
      uploaderVisitorId: id, uploaderName: "署名访客",
    });
  });
});

describe("upload quota", () => {
  it("caps the daily file count per IP", () => {
    const ipHash = guard.hashIp("10.9.9.9");
    for (let i = 0; i < guard.DAILY_UPLOAD_MAX_FILES; i += 1) {
      expect(guard.checkUploadQuota(ipHash, 1024).allowed).toBe(true);
    }
    const blocked = guard.checkUploadQuota(ipHash, 1024);
    expect(blocked.allowed).toBe(false);
    if (blocked.allowed) throw new Error("expected the quota to block");
    expect(blocked.message).toContain("今日上传次数已用完");
  });

  it("caps the daily byte budget per IP", () => {
    const ipHash = guard.hashIp("10.9.9.8");
    guard.recordUploadUsage({ ipHash, bytes: 500 * guard.BYTES_PER_MB, itemId: "itm_test" });
    const blocked = guard.checkUploadQuota(ipHash, 20 * guard.BYTES_PER_MB);
    expect(blocked.allowed).toBe(false);
    if (blocked.allowed) throw new Error("expected the byte quota to block");
    expect(blocked.message).toContain("今日上传流量已用完");
  });
});
