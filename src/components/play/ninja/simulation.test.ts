import { describe, expect, it } from "vitest";
import { contactTime, createNinjaSimulation, type Target } from "./simulation";

const field = () => ({ width: 720, height: 1280 });
const step = 1 / 60;

function target(x: number, bomb = false): Target {
  return { x, y: 500, prevX: x, prevY: 500, angle: 0, prevAngle: 0,
    vx: 0, vy: 0, spin: 0, radius: 30, asset: 0, bomb };
}

describe("ninja simulation", () => {
  it("detects targets between sparse pointer samples and rejects slow drags", () => {
    const from = { x: 0, y: 500 }, to = { x: 700, y: 500 };
    expect(contactTime(from, to, target(200))).toBeCloseTo(170 / 700);
    expect(contactTime(from, to, { ...target(200), y: 540 })).toBeNull();
    const game = createNinjaSimulation("ninja-classic", field(), 3);
    for (const x of [550, 350, 100]) game.targets.add(target(x));
    expect(game.slash(from, to, 2000)).toEqual([]);
    expect(game.slash(from, to, 18).map(({ target }) => target.x)).toEqual([100, 350, 550]);
    expect(game.combo).toBe(3);
    expect(game.score).toBe(45);
    expect(game.slash(from, to, 18)).toEqual([]);
  });

  it("ends classic on the first bomb contact and applies the timed penalty", () => {
    for (const mode of ["ninja-classic", "ninja-timed"] as const) {
      const game = createNinjaSimulation(mode, field(), 3);
      game.targets.add(target(100));
      game.targets.add(target(200, true));
      game.targets.add(target(300));
      const cuts = game.slash({ x: 0, y: 500 }, { x: 400, y: 500 }, 16);
      expect(game.roundOver).toBe(mode === "ninja-classic");
      expect(cuts).toHaveLength(mode === "ninja-classic" ? 2 : 3);
      expect(game.score).toBe(10);
    }
  });

  it("counts three classic misses and keeps timed rounds running until 60 seconds", () => {
    const classic = createNinjaSimulation("ninja-classic", field(), 3, () => 0.5);
    for (let i = 0; i < 360 && !classic.roundOver; i++) classic.step(step);
    expect(classic.roundOver).toBe(true);
    expect(classic.misses).toBe(3);
    const timed = createNinjaSimulation("ninja-timed", field(), 3, () => 0);
    let peak = 0;
    for (let i = 0; i < 3599; i++) {
      timed.step(step);
      peak = Math.max(peak, timed.targets.size);
    }
    expect(timed.roundOver).toBe(false);
    expect(timed.misses).toBe(0);
    expect(peak).toBeGreaterThanOrEqual(20);
    expect(peak).toBeLessThanOrEqual(24);
    timed.step(step);
    expect(timed.roundOver).toBe(true);
    expect(timed.elapsed).toBe(60);
  });

  it("preserves a target's relative position when rotating the field", () => {
    const game = createNinjaSimulation("ninja-classic", field(), 3);
    const fruit = target(360);
    game.targets.add(fruit);
    game.resize(1280, 720);
    expect(fruit.x).toBeCloseTo(640);
    expect(fruit.y).toBeCloseTo(500 * 720 / 1280);
    expect(fruit.prevX).toBe(fruit.x);
  });
});
