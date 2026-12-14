import { describe, expect, it } from "vitest";
import { contactTime, createNinjaSimulation, cutRate, type Target } from "./simulation";
import { earnedAchievements } from "./achievements";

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
    const game = createNinjaSimulation("ninja-classic", field(), 3, () => 0.5);
    for (const x of [550, 350, 100]) game.targets.add(target(x));
    expect(game.slash(from, to, 2000)).toEqual([]);
    expect(game.slash(from, to, 18).map(({ target }) => target.x)).toEqual([100, 350, 550]);
    expect(game.combo).toBe(3);
    expect(game.score).toBe(75);
    expect(game.slash(from, to, 18)).toEqual([]);
  });

  it("ends classic on the first bomb contact and applies the timed penalty", () => {
    for (const mode of ["ninja-classic", "ninja-timed"] as const) {
      const game = createNinjaSimulation(mode, field(), 3, () => 0.5);
      game.targets.add(target(100));
      game.targets.add(target(200, true));
      game.targets.add(target(300));
      const cuts = game.slash({ x: 0, y: 500 }, { x: 400, y: 500 }, 16);
      expect(game.roundOver).toBe(false);
      expect(cuts).toHaveLength(mode === "ninja-classic" ? 2 : 3);
      expect(game.score).toBe(mode === "ninja-classic" ? 20 : 30);
      game.step(0.24);
      expect(game.roundOver).toBe(false);
      game.step(0.01);
      expect(game.roundOver).toBe(mode === "ninja-classic");
    }
  });

  it("uses device thresholds, assist and device-specific radii", () => {
    const from = { x: 60, y: 500 }, to = { x: 100, y: 500 };
    const game = createNinjaSimulation("ninja-classic", field(), 3, () => 0.5);
    game.targets.add(target(100));
    expect(game.slash(from, to, 130, { device: "mouse" })).toHaveLength(0);
    expect(game.slash(from, to, 130, { device: "pen" })).toHaveLength(0);
    expect(game.slash(from, to, 130, { device: "touch" })).toHaveLength(1);
    game.targets.add(target(100));
    expect(game.slash(from, to, 130, { device: "mouse", assist: true })).toHaveLength(1);
    game.targets.add(target(100));
    const edge = { x: 60, y: 532 }, edgeEnd = { x: 160, y: 532 };
    expect(game.slash(edge, edgeEnd, 20, { device: "mouse" })).toHaveLength(0);
    expect(game.slash(edge, edgeEnd, 20, { device: "touch" })).toHaveLength(1);
    const bomb = { ...target(125, true), y: 528 };
    game.targets.add(bomb);
    expect(game.slash(from, { x: 165, y: from.y }, 20, { device: "touch" })).toHaveLength(0);
    expect(game.endStroke()).toHaveLength(0);
    expect(game.targets.has(bomb)).toBe(true);
  });

  it("protects a shallow bomb graze before or after a fruit across samples", () => {
    for (const fruitFirst of [false, true]) {
      const game = createNinjaSimulation("ninja-classic", field(), 3, () => 0.5);
      const bomb = { ...target(fruitFirst ? 160 : 70, true), y: 523 };
      game.targets.add(bomb);
      game.targets.add(target(fruitFirst ? 70 : 160));
      const p = (x: number) => ({ x, y: 500 });
      const cuts = [...game.slash(p(0), p(110), 15, { timeMs: 15 }),
        ...game.slash(p(110), p(220), 15, { timeMs: 30 }), ...game.endStroke()];
      expect(cuts).toHaveLength(1);
      expect(cuts[0].target.bomb).toBe(false);
      expect(game.targets.has(bomb)).toBe(true);
    }
  });

  it("resolves an unprotected graze on expiry or stroke end", () => {
    for (const expired of [false, true]) {
      const game = createNinjaSimulation("ninja-classic", field(), 3, () => 0.5);
      game.targets.add({ ...target(80, true), y: 523 });
      expect(game.slash({ x: 0, y: 500 }, { x: 140, y: 500 }, 15)).toHaveLength(0);
      const cuts = expired ? game.step(0.041) : game.beginStroke();
      expect(cuts.map(({ target }) => target.bomb)).toEqual([true]);
    }
  });

  it("rejects fruit outside the 40 ms graze window and clears protection between strokes", () => {
    const p = (x: number) => ({ x, y: 500 });
    for (const sameStroke of [true, false]) {
      const game = createNinjaSimulation("ninja-classic", field(), 3, () => 0.99);
      game.targets.add(target(60));
      game.targets.add({ ...target(160, true), y: 523 });
      expect(game.slash(p(0), p(105), 15, { timeMs: 15 })).toHaveLength(1);
      if (!sameStroke) game.beginStroke();
      const timeMs = sameStroke ? 75 : 30;
      expect(game.slash(p(105), p(220), 15, { timeMs })).toHaveLength(0);
      expect(game.endStroke()[0]?.target.bomb).toBe(true);
    }
  });

  it("always awards direct cuts within the inner 15% and keeps the outer 8% chance", () => {
    const game = createNinjaSimulation("ninja-classic", field(), 3, () => 0.99);
    game.targets.add(target(80));
    game.targets.add({ ...target(160), y: 504.5 });
    game.targets.add({ ...target(240), y: 504.51 });
    const cuts = game.slash({ x: 0, y: 500 }, { x: 320, y: 500 }, 15);
    expect(cuts.map(({ critical }) => critical)).toEqual([true, true, false]);
    const lucky = createNinjaSimulation("ninja-classic", field(), 3, () => 0.079);
    lucky.targets.add({ ...target(80), y: 510 });
    expect(lucky.slash({ x: 0, y: 500 }, { x: 160, y: 500 }, 15)[0]).toMatchObject({ critical: true, points: 20 });
    const coalesced = createNinjaSimulation("ninja-classic", field(), 3, () => 0.99);
    coalesced.targets.add(target(80));
    expect(coalesced.slash({ x: 45, y: 500 }, { x: 53, y: 500 }, 4)[0]).toMatchObject({ critical: true });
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
    expect(peak).toBeGreaterThanOrEqual(12);
    expect(peak).toBeLessThanOrEqual(24);
    timed.step(step);
    expect(timed.roundOver).toBe(true);
    expect(timed.elapsed).toBe(60);
  });

  it("stacks freeze and pomegranate motion, doubles points, and expires effects on the round clock", () => {
    const game = createNinjaSimulation("ninja-timed", field(), 3, () => 0.5);
    const swipe = (x: number) => game.slash({ x: x - 40, y: 500 }, { x: x + 40, y: 500 }, 15);
    for (const [x, special] of [[100, "double"], [220, "freeze"], [340, "frenzy"]] as const) {
      game.targets.add({ ...target(x), special });
      swipe(x);
    }
    const pomegranate: Target = { ...target(460), special: "pomegranate", vx: 100 };
    game.targets.add(pomegranate);
    expect(swipe(460)[0]).toMatchObject({ points: 4, split: false });
    expect(game.powerups).toEqual([
      { kind: "pomegranate", remaining: 1.5 }, { kind: "freeze", remaining: 5 },
      { kind: "frenzy", remaining: 5 }, { kind: "double", remaining: 8 },
    ]);
    game.step(0.1);
    expect(pomegranate.x).toBeCloseTo(460);
    expect(game.slash({ x: 450, y: 500 }, { x: 505, y: 500 }, 15)).toHaveLength(0);
    for (let i = 2; i <= 4; i++) expect(swipe(460)[0]).toMatchObject({ points: 4, split: false });
    expect(game.targets.has(pomegranate)).toBe(true);
    expect(game.step(1.4)).toEqual([expect.objectContaining({ points: 0, split: true, target: pomegranate })]);
    expect(game.targets.has(pomegranate)).toBe(false);
    expect(game.stats.specials).toEqual({ pomegranate: 1, freeze: 1, frenzy: 1, double: 1 });
    expect(game.stats.pomegranateSlices).toBe(4);
    game.step(0.1);
    expect(game.powerups.map(({ kind }) => kind)).toEqual(["freeze", "frenzy", "double"]);
    game.step(3.4);
    expect(game.powerups).toEqual([{ kind: "double", remaining: 3 }]);
  });

  it("regains one classic chance at 100 and displays a half-second miss marker", () => {
    const game = createNinjaSimulation("ninja-classic", field(), 3, () => 0.5);
    game.targets.add({ ...target(100), y: field().height + 31, vy: 1 });
    game.step(step);
    expect(game.misses).toBe(1);
    expect(game.missMarks[0].until - game.elapsed).toBeCloseTo(0.6);
    for (let i = 0; i < 10; i++) {
      game.beginStroke();
      game.targets.add(target(100));
      const [cut] = game.slash({ x: 0, y: 510 }, { x: 180, y: 510 }, 15);
      expect(cut.regained).toBe(i === 9);
    }
    expect(game.misses).toBe(0);
    game.step(0.6);
    expect(game.missMarks).toHaveLength(0);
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

  it("ends arcade and daily at 60 seconds and keeps zen bomb-free until 90", () => {
    for (const mode of ["ninja-arcade", "ninja-daily", "ninja-zen"] as const) {
      const zen = mode === "ninja-zen";
      const duration = zen ? 90 : 60;
      const game = createNinjaSimulation(mode, field(), 6, () => 0.5);
      game.targets.add(target(100));
      const [cut] = game.slash({ x: 0, y: 500 }, { x: 180, y: 500 }, 15);
      expect(cut.points).toBe(20);
      expect(game.stats).toMatchObject({ fruit: 1, criticals: 1, byAsset: [1, 0, 0, 0, 0, 0] });
      let sawBomb = false;
      for (let tick = 1; tick < duration * 60; tick++) {
        game.step(step);
        sawBomb ||= [...game.targets].some(({ bomb }) => bomb);
      }
      expect(sawBomb).toBe(!zen);
      expect(game.roundOver).toBe(false);
      expect(game.misses).toBe(0);
      game.step(step);
      expect(game.elapsed).toBe(duration);
      expect(game.roundOver).toBe(true);
    }
  });

  it("measures cut rate and unlocks the requested achievement boundaries", () => {
    const { stats } = createNinjaSimulation("ninja-classic", field(), 3, () => 0.5);
    expect(cutRate(stats)).toBeNull();
    Object.assign(stats, { fruit: 19, missed: 1, bestCombo: 6, criticals: 20 });
    const round = { score: 800, durationMs: 180_000 };
    expect(cutRate(stats)).toBe(0.95);
    expect(earnedAchievements(stats, "ninja-classic", round)).toEqual(expect.arrayContaining(["six", "critical", "precision", "survival"]));
    Object.assign(stats, { fruit: 18, bestCombo: 5, criticals: 19 });
    expect(earnedAchievements(stats, "ninja-classic", { ...round, durationMs: 179_999 })).toEqual(["first"]);
  });
});
