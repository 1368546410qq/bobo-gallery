import { describe, expect, it } from "vitest";
import { cardPose, layouts, nearbyIndices, offsetFrom, visibility, wrap, type Layout } from "./canvas-layout";

describe("continuous 3D gallery", () => {
  it("keeps a bounded window of unique works, including filtered galleries", () => {
    for (const count of [1, 2, 7, 12, 15, 16, 216, 217]) {
      const window = nearbyIndices(0, count);
      expect(new Set(window).size).toBe(Math.min(15, count));
      expect(window).toContain(0);
      expect(window).toContain(count - 1);
      expect(window.every(i => i >= 0 && i < count)).toBe(true);
    }
  });
  it("recycles only one fully faded work when crossing the old boundary or either seam", () => {
    for (const front of [11, 12, 215, 0]) {
      for (const step of [-1, 1]) {
        const before = nearbyIndices(front, 216);
        const after = nearbyIndices(wrap(front + step, 216), 216);
        expect(before.filter(i => after.includes(i))).toHaveLength(14);
        for (const i of [...before, ...after]) {
          if (before.includes(i) && after.includes(i)) continue;
          expect(visibility(offsetFrom(i, front + step * .5, 216), 216)).toBe(0);
        }
      }
    }
  });
  it("passes every work in order in either direction without a position jump", () => {
    for (let i = -217; i <= 217; i++) {
      const index = wrap(i, 217);
      expect(offsetFrom(index, i, 217)).toBe(0);
      expect(offsetFrom(index, i - .25, 217)).toBe(.25);
      expect(offsetFrom(index, i + .25, 217)).toBe(-.25);
    }
  });
  it("fades gradually at both ends and keeps a single result visible", () => {
    expect(visibility(0, 1)).toBe(1);
    expect(visibility(0, 216)).toBe(1);
    expect(visibility(-5, 216)).toEqual(visibility(5, 216));
    expect(visibility(5, 216)).toBeGreaterThan(0);
    expect(visibility(5, 216)).toBeLessThan(1);
    expect(visibility(6, 216)).toBe(0);
  });
  it.each(Object.keys(layouts) as Layout[])("centers and smoothly moves a %s print", layout => {
    const center = cardPose(layout, 0);
    expect(center.x).toBeCloseTo(0);
    expect(center.y).toBeCloseTo(0);
    expect(center.z).toBeGreaterThan(0);
    for (let i = -600; i < 600; i++) {
      const a = cardPose(layout, i / 100), b = cardPose(layout, (i + 1) / 100);
      expect(a.z + 340).toBeLessThan(1350);
      expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(10);
    }
  });
});
