import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";

const cookieState = vi.hoisted(() => ({ token: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieState.token ? { name, value: cookieState.token } : undefined),
    set: () => {},
    delete: () => {},
  }),
}));

let requireAdminPage: () => Promise<{ username: string }>;

async function signedToken(subject: string, claims: Record<string, string> = { role: "admin" }): Promise<string> {
  const { appSecret } = await import("../../../lib/env");
  const { SignJWT } = await import("jose");
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(appSecret()));
}

beforeAll(async () => {
  process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), "bobo-session-test-"));
  process.env.APP_SECRET = "vitest-secret-vitest-secret-vitest-secret-02";
  const mod = await import("./session");
  requireAdminPage = mod.requireAdminPage;
});

describe("admin page guard", () => {
  it("redirects an unauthenticated visitor to /admin/login", async () => {
    cookieState.token = undefined;
    await expect(requireAdminPage()).rejects.toThrow(/NEXT_REDIRECT/);
  });

  it("rejects a forged session cookie", async () => {
    cookieState.token = await signedToken("admin").then((t) => `${t}x`);
    await expect(requireAdminPage()).rejects.toThrow(/NEXT_REDIRECT/);
  });

  it("admits a valid admin session", async () => {
    cookieState.token = await signedToken("admin");
    await expect(requireAdminPage()).resolves.toEqual({ username: "admin" });
  });

  it("does not accept a visitor token as an admin session", async () => {
    cookieState.token = await signedToken("vis_test", { kind: "visitor" });
    await expect(requireAdminPage()).rejects.toThrow(/NEXT_REDIRECT/);
  });
});
