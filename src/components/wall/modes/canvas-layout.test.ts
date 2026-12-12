import { describe, expect, it } from "vitest";
import { canvasLayout, zoomCanvasAt, canvasVisible, fitCanvasBox } from "./canvas-layout";

const overlaps = (a: { x: number; y: number; w: number; h: number }, b: typeof a) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const works = Array.from({ length: 240 }, (_, n) => ({
  id: `work-${n}`, width: n % 11 === 0 ? 3200 : 400 + n % 6 * 140,
  height: n % 9 === 0 ? 2400 : 600,
  createdAt: Date.UTC(2026, 11 - n % 18, 5),
}));

describe("canvas layout", () => {
  it("lays out every work once without overlaps within or between month islands", () => {
    const result = canvasLayout(works, ["work-3", "work-1"], 1100);
    expect(result.works).toHaveLength(240);
    expect(new Set(result.works.map(work => work.id)).size).toBe(240);
    for (const [i, a] of result.regions.entries()) {
      for (const b of result.regions.slice(i + 1)) expect(overlaps(a, b)).toBe(false);
      const children = result.works.filter(work => work.region === a.id);
      for (const [j, child] of children.entries()) {
        expect(child.x).toBeGreaterThanOrEqual(a.x);
        expect(child.y).toBeGreaterThanOrEqual(a.y);
        expect(child.x + child.w).toBeLessThanOrEqual(a.x + a.w + .001);
        expect(child.y + child.h).toBeLessThanOrEqual(a.y + a.h + .001);
        for (const sibling of children.slice(j + 1)) expect(overlaps(child, sibling)).toBe(false);
        const original = works.find(work => work.id === child.id)!;
        expect(child.w / child.h).toBeCloseTo(original.width / original.height);
      }
    }
    expect(result.regions[0]?.id).toBe("cover");
    expect(result.works.filter(work => work.region === "cover").map(work => work.id)).toEqual(["work-3", "work-1"]);
  });

  it("handles empty input, only covers, invalid legacy dimensions, and deterministic placement", () => {
    expect(canvasLayout([], [], 900).works).toEqual([]);
    const input = [{ ...works[0]!, width: 0, height: 0 }];
    const result = canvasLayout(input, ["work-0"], 900);
    expect(result.regions).toHaveLength(1);
    expect(result.works[0]!.w).toBe(320);
    expect(result.works[0]!.h).toBe(320);
    expect(canvasLayout(works, [], 900)).toEqual(canvasLayout(works, [], 900));
  });

  it("preserves the world point beneath the zoom origin and clamps scale", () => {
    const pose = { x: 100, y: -50, scale: 1 };
    const next = zoomCanvasAt(pose, { x: 250, y: 100 }, 2);
    expect(next).toEqual({ x: -50, y: -200, scale: 2 });
    expect(zoomCanvasAt(pose, { x: 0, y: 0 }, 10).scale).toBe(2.5);
    expect(zoomCanvasAt(pose, { x: 0, y: 0 }, .01).scale).toBe(.2);
  });

  it("virtualizes against one viewport of overscan and fits a target at the center", () => {
    const pose = { x: 0, y: 0, scale: 1 };
    expect(canvasVisible({ x: 1800, y: 0, w: 100, h: 100 }, pose, { w: 1000, h: 800 })).toBe(true);
    expect(canvasVisible({ x: 2200, y: 0, w: 100, h: 100 }, pose, { w: 1000, h: 800 })).toBe(false);
    const box = { x: 300, y: 500, w: 400, h: 200 };
    const fit = fitCanvasBox(box, { w: 1000, h: 800 });
    expect((box.x + box.w / 2) * fit.scale + fit.x).toBeCloseTo(500);
    expect((box.y + box.h / 2) * fit.scale + fit.y).toBeCloseTo(400);
  });
});
