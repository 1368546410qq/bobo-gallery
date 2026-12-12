import { describe, expect, it } from "vitest";
import { wallHref } from "./format";
import { resolveWallView } from "./modes/view";

const ids = ["issues", "reader"];

describe("wall views", () => {
  it("uses the URL first, including an explicit default", () => {
    expect(resolveWallView(ids, "reader", "issues")).toBe("reader");
    expect(resolveWallView(ids, "issues", "reader")).toBe("issues");
  });

  it("restores a registered preference only when the URL omits view", () => {
    expect(resolveWallView(ids, null, "reader")).toBe("reader");
    expect(resolveWallView(ids, "future", "reader")).toBe("issues");
    expect(resolveWallView(["issues"], null, "reader")).toBe("issues");
  });

  it("preserves the active view alongside all filters and omits defaults", () => {
    expect(wallHref({ view: "reader", q: " 波波 ", tag: "gif", sort: "likes" }))
      .toBe("/?q=%E6%B3%A2%E6%B3%A2&tag=gif&sort=likes&view=reader");
    expect(wallHref({ view: "issues", sort: "new" })).toBe("/");
  });
});
