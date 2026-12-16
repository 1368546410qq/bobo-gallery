import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({ identified: true, configured: true, enabled: true }));
vi.mock("@/lib/visitor", () => ({ getVisitorFromCookie: async () => mocks.identified ? { id: "visitor-1" } : null }));
vi.mock("@/lib/bobo-guide", () => ({ getGuideConfig: () => ({ enabled: mocks.enabled, model: "deepseek-v4-flash", skill: "馆员指令", sealedKey: mocks.configured ? "encrypted" : undefined }),
  unsealGuideKey: () => "test-only-key" }));
vi.mock("@/lib/ratelimit", () => ({ consume: () => ({ allowed: true }) }));
vi.mock("@/lib/upload-guard", () => ({ requestIpHash: () => "hashed" }));

const request = (role = "user") => new Request("http://localhost/api/bobo", { method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ messages: [{ role, content: "你好" }] }) });

beforeEach(() => { mocks.identified = mocks.configured = mocks.enabled = true; });
afterEach(() => vi.unstubAllGlobals());

it("refuses an existing visitor's chat after the guide is disabled even with a saved key", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  mocks.enabled = false;
  expect((await POST(request())).status).toBe(403);
  expect(fetch).not.toHaveBeenCalled();
});

it("sends the stored skill and visitor message to DeepSeek without returning the key", async () => {
  const deepseek = vi.fn(async (_url: string, init: RequestInit) => {
    expect(init.headers).toMatchObject({ Authorization: "Bearer test-only-key" });
    expect(JSON.parse(String(init.body))).toMatchObject({ model: "deepseek-v4-flash",
      messages: [{ role: "system", content: "馆员指令" }, { role: "user", content: "你好" }] });
    return Response.json({ choices: [{ message: { content: "你好，我是波波。" } }] });
  });
  vi.stubGlobal("fetch", deepseek);
  const response = await POST(request());
  expect(deepseek).toHaveBeenCalledWith("https://api.deepseek.com/chat/completions", expect.any(Object));
  expect(await response.json()).toEqual({ reply: "你好，我是波波。" });
});

it("rejects anonymous users, system messages and missing configuration before calling DeepSeek", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  mocks.identified = false;
  expect((await POST(request())).status).toBe(401);
  mocks.identified = true;
  expect((await POST(request("system"))).status).toBe(400);
  mocks.configured = false;
  expect((await POST(request())).status).toBe(503);
  expect(fetch).not.toHaveBeenCalled();
});
