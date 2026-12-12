import { describe, expect, it } from "vitest";
import { hallOffset, hallPosition, nearestHallWork } from "./hall-model";

describe("hall coordinates", () => {
  it("maps vertical distance to horizontal distance one for one, clamped at both ends", () => {
    expect(hallOffset(100, 200, 1200)).toBe(0);
    expect(hallOffset(650, 200, 1200)).toBe(450);
    expect(hallOffset(2000, 200, 1200)).toBe(1200);
    expect(hallOffset(650, 200, 0)).toBe(0);
  });

  it("centers a work and keeps its position when the final month grows", () => {
    const work = { left: 1000, width: 400 };
    expect(hallPosition(work, 1000, 1800)).toBe(700);
    expect(hallPosition(work, 1000, 4200)).toBe(700);
    expect(hallOffset(900, 200, 1800)).toBe(hallOffset(900, 200, 4200));
    expect(hallPosition({ left: 0, width: 50 }, 1000, 1800)).toBe(0);
    expect(hallPosition({ left: 3000, width: 50 }, 1000, 1800)).toBe(1800);
  });

  it("selects the closest center, handles empty halls and preserves earlier work on ties", () => {
    const works = [{ left: 400, width: 200 }, { left: 900, width: 400 }];
    expect(nearestHallWork(works, 0, 1000)).toBe(0);
    expect(nearestHallWork(works, 300, 1000)).toBe(0);
    expect(nearestHallWork(works, 400, 1000)).toBe(1);
    expect(nearestHallWork([], 0, 1000)).toBe(-1);
  });
});
