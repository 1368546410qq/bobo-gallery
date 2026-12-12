import { describe, expect, it } from "vitest";
import { readerPages, readerPreviewRange } from "./reader-model";

const december = Date.parse("2026-11-30T16:00:00Z");
const november = december - 1;
const items = [
  { id: "cover", createdAt: november },
  { id: "a", createdAt: december },
  { id: "b", createdAt: november },
  { id: "c", createdAt: december },
];

describe("reader pages", () => {
  it("keeps ranked items and cover numbers in wall order, with a chapter only at each month's first work", () => {
    const pages = readerPages(items, ["cover"], [...items, { id: "unloaded", createdAt: december }]);
    expect(pages.map(page => page.kind === "chapter" ? `${page.month}:${page.count}` : `${page.id}:${page.position}`))
      .toEqual(["cover:0", "2026-12:3", "a:1", "2026-11:1", "b:2", "c:3"]);
  });

  it("handles no works, covers only, and chapter counts before the full index arrives", () => {
    expect(readerPages([], [])).toEqual([]);
    expect(readerPages(items.slice(0, 1), ["cover"]).map(page => page.kind)).toEqual(["work"]);
    expect(readerPages(items, []).find(page => page.kind === "chapter")).toMatchObject({ month: "2026-11", count: 2 });
  });

  it("limits previews to the active work and two on either side", () => {
    expect(readerPreviewRange(0, 10)).toEqual([0, 1, 2]);
    expect(readerPreviewRange(4, 10)).toEqual([2, 3, 4, 5, 6]);
    expect(readerPreviewRange(9, 10)).toEqual([7, 8, 9]);
    expect(readerPreviewRange(0, 0)).toEqual([]);
  });
});
