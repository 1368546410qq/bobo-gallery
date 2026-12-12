import { describe, expect, it } from "vitest";
import type { WallIndexItem } from "@/lib/query";
import { groupIndexByMonth, nearestIndexItem } from "./index-model";

function entry(id: string, index: number, date: string): WallIndexItem {
  return { id, index, createdAt: Date.parse(date), thumb: "/thumb", name: id, kind: "image" };
}

describe("home index", () => {
  it("keeps the cover separate and merges nonadjacent occurrences of a Beijing month", () => {
    const entries = [
      entry("cover", 1, "2025-01-01T03:00:00Z"),
      entry("first", 2, "2026-11-30T16:00:00Z"),
      entry("second", 3, "2026-11-30T15:59:00Z"),
      entry("third", 4, "2026-12-03T00:00:00Z"),
    ];
    const groups = groupIndexByMonth(entries, ["cover"]);
    expect(groups.map(({ key, label, items }) => [key, label, items.map(({ id }) => id)])).toEqual([
      ["cover", "封面", ["cover"]],
      ["2026-12", "26.12", ["first", "third"]],
      ["2026-11", "26.11", ["second"]],
    ]);
  });

  it("groups all opening works before normal months without duplicating them", () => {
    const entries = [
      entry("old", 1, "2025-01-01T03:00:00Z"),
      entry("recent", 2, "2026-11-30T16:00:00Z"),
      entry("regular", 3, "2026-11-30T16:00:00Z"),
    ];
    const groups = groupIndexByMonth(entries, ["old", "recent"]);
    expect(groups.map(({ label, items }) => [label, items.map(({ id }) => id)])).toEqual([
      ["开幕展", ["old", "recent"]],
      ["26.12", ["regular"]],
    ]);
  });

  it("uses the nearest visible center and breaks exact ties by wall order", () => {
    const bounds = { top: 40, bottom: 760, width: 1200 };
    const boxes = [
      { id: "hidden", index: 1, top: 0, bottom: 39, left: 300, right: 900 },
      { id: "left", index: 2, top: 300, bottom: 500, left: 0, right: 400 },
      { id: "right", index: 3, top: 300, bottom: 500, left: 800, right: 1200 },
      { id: "near", index: 4, top: 400, bottom: 600, left: 500, right: 700 },
    ];
    expect(nearestIndexItem(boxes, bounds)).toBe("near");
    expect(nearestIndexItem(boxes.slice(0, -1).reverse(), bounds)).toBe("left");
    expect(nearestIndexItem(boxes.slice(0, 1), bounds)).toBeNull();
  });
});
