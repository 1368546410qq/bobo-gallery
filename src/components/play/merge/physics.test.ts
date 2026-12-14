import { expect, it } from "vitest";
import Matter from "matter-js";
import { hashSeed, seededRandom } from "@/lib/play/random";
import { createMergePhysics, levelRadii, WARNING_Y, WIDTH } from "./physics";
import { MERGE } from "./tuning";

const STEP = 1 / 60;

it("replays identical daily drops for the same seed with hold, pop and upgrade disabled", () => {
  function run(period: string) {
    const game = createMergePhysics(8, seededRandom(hashSeed(`merge:${period}`)), "daily");
    const levels = [];
    for (const x of [50, 120, 240, 350, 50, 350, 50, 350]) {
      expect(game.canHold).toBe(false);
      expect(game.hold()).toBe(false);
      game.aimAt(x);
      game.drop();
      levels.push(game.lastDroppedLevel);
      for (let i = 0; i < 30; i++) game.step(STEP);
    }
    const [target] = game.balls.values();
    expect(game.usePower("pop", target)).toBe(false);
    expect(game.usePower("upgrade", target)).toBe(false);
    expect(game.usePower("shake")).toBe(true);
    game.dispose();
    return levels;
  }
  expect(run("2026-12-14")).toEqual(run("2026-12-14"));
  expect(run("2026-12-14")).not.toEqual(run("2026-12-15"));
});

it("never warns in zen and clears the higher half of a pile, rounded up", () => {
  const game = createMergePhysics(8, () => 0, "zen");
  for (const x of [50, 200, 350]) {
    game.aimAt(x);
    game.drop();
    for (let i = 0; i < 30; i++) game.step(STEP);
  }
  const balls = [...game.balls.values()];
  balls.forEach(({ body }, i) => {
    Matter.Body.setPosition(body, { x: 50 + 150 * i, y: 50 + 40 * i });
    Matter.Body.setStatic(body, true);
  });
  for (let i = 0; i < 300; i++) game.step(STEP);
  expect(game.dangerRemaining).toBeNull();
  expect(game.failed).toBe(false);
  expect(game.clearHalf()).toBe(2);
  expect([...game.balls.values()]).toEqual([balls[2]]);
  game.dispose();
});

it("holds once per drop, swaps the stored piece, and validates power targets", () => {
  const samples = [0, 0.2, 0.4, 0.6, 0.8];
  const game = createMergePhysics(8, () => samples.shift() ?? 0);
  expect(game.hold()).toBe(true);
  expect([game.current, game.held, game.next]).toEqual([1, 0, 2]);
  expect(game.hold()).toBe(false);
  expect(game.drop()).toBe(true);
  expect(game.hold()).toBe(true);
  expect([game.current, game.held, game.next]).toEqual([0, 2, 3]);
  const [ball] = game.targets("pop");
  expect(game.usePower("shake")).toBe(true);
  expect(game.usePower("upgrade", ball)).toBe(true);
  expect(game.usePower("pop", ball)).toBe(false);
  const [replacement] = game.targets("pop");
  expect(replacement.level).toBe(2);
  expect(game.usePower("pop", replacement)).toBe(true);
  expect(game.usePower("shake")).toBe(false);
  game.dispose();
});

it("gives assisted rounds four continuous seconds above the line", () => {
  const game = createMergePhysics(5, () => 0);
  game.setAssist(true);
  game.drop();
  Matter.Body.setStatic([...game.balls.values()][0].body, true);
  for (let i = 0; i < 299; i++) game.step(STEP);
  expect(game.failed).toBe(false);
  expect(game.dangerRemaining).toBeLessThan(0.1);
  for (let i = 0; i < 4; i++) game.step(STEP);
  expect(game.failed).toBe(true);
  game.dispose();
});

it.each([5, 11])("scales %i levels and restricts draws to the first five with a 0.5-second cooldown", (count) => {
  const sizes = levelRadii(count);
  expect(sizes[0]).toBe(18);
  expect(sizes.at(-1)).toBeCloseTo(150);
  expect(sizes[2] / sizes[1]).toBeCloseTo(sizes[1] / sizes[0]);
  const game = createMergePhysics(count, () => 0.99);
  expect(game.current).toBe(4);
  game.aimAt(WIDTH * 2);
  expect(game.drop()).toBe(true);
  const ball = [...game.balls.values()][0];
  expect(ball.body.position.x).toBeCloseTo(WIDTH - sizes[4] - 1);
  for (let i = 0; i < 29; i++) game.step(STEP);
  expect(game.drop()).toBe(false);
  game.step(STEP);
  expect(game.ready).toBe(true);
  game.dispose();
});

it("resolves a three-way contact once per ball and merges at the contact midpoint", () => {
  const game = createMergePhysics(5, () => 0);
  for (const x of [50, 200, 350]) {
    game.aimAt(x);
    game.drop();
    for (let i = 0; i < 30; i++) game.step(STEP);
  }
  const balls = [...game.balls.values()];
  balls.forEach(({ body }, i) => {
    Matter.Body.setPosition(body, { x: 172 + i * 28, y: 500 });
    Matter.Body.setVelocity(body, { x: 0, y: 0 });
  });
  const merges = game.step(STEP);
  expect(merges).toHaveLength(1);
  expect(merges[0]).toMatchObject({ level: 1, points: 3, largest: false });
  expect(Math.abs(merges[0].x - 200)).toBeLessThan(20);
  expect([...game.balls.values()].map((b) => b.level)).toEqual([0]);
  expect(game.attractions).toHaveLength(1);
  for (let i = 0; i < 6; i++) game.step(STEP);
  expect([...game.balls.values()].map((b) => b.level).sort()).toEqual([0, 1]);
  game.dispose();
});

it("buffers only the latest drop aim and guides to the first obstruction", () => {
  const game = createMergePhysics(5, () => 0);
  game.drop();
  game.aimAt(60);
  game.requestDrop();
  game.aimAt(320);
  game.requestDrop();
  game.aimAt(160);
  for (let i = 0; i < 30; i++) game.step(STEP);
  expect([...game.balls.values()].map(({ body }) => body.position.x)).toEqual([200, 320]);
  expect(game.guide(320).contactY).toBeLessThan(game.guide(160).contactY);
  for (let i = 0; i < 30; i++) game.step(STEP);
  expect(game.balls.size).toBe(2);
  game.dispose();
});

it("removes both largest balls and awards the bonus", () => {
  const game = createMergePhysics(5, () => 0.99);
  const merges = [];
  for (const x of [151, 249]) {
    game.aimAt(x);
    game.drop();
    for (let i = 0; i < 120; i++) merges.push(...game.step(STEP));
  }
  expect(merges).toEqual([expect.objectContaining({ level: 4, largest: true, points: 150 })]);
  expect(game.balls.size).toBe(0);
  game.dispose();
});

it("reproducibly launches a full-size highest-level ball with capped inherited velocity", () => {
  function run() {
    const game = createMergePhysics(5, () => 0.7);
    game.aimAt(100);
    game.drop();
    for (let i = 0; i < 30; i++) game.step(STEP);
    game.aimAt(300);
    game.drop();
    [...game.balls.values()].forEach(({ body }, i) => {
      Matter.Body.setPosition(body, { x: 115 + 170 * i, y: 330 });
      Matter.Body.setVelocity(body, { x: 0, y: 18 });
    });
    expect(game.step(STEP)).toEqual([expect.objectContaining({ level: 4, largest: false })]);
    expect(game.balls.size).toBe(0);
    const [{ velocity }] = game.attractions;
    expect(Math.hypot(velocity.x, velocity.y)).toBeCloseTo(MERGE.maxMergeSpeed, 10);
    for (let i = 0; i < 6; i++) game.step(STEP);
    const [{ body, level }] = [...game.balls.values()];
    expect(level).toBe(4);
    expect(body.circleRadius).toBeCloseTo(game.radii.at(-1)!);
    const result = { velocity, position: { ...body.position } };
    game.dispose();
    return result;
  }
  expect(run()).toEqual(run());
});

it("grants new drops one second, then requires a continuous two seconds above the line", () => {
  const game = createMergePhysics(5, () => 0);
  game.drop();
  const [{ body }] = [...game.balls.values()];
  Matter.Body.setStatic(body, true);
  for (let i = 0; i < 59; i++) game.step(STEP);
  expect(game.danger).toBe(false);
  for (let i = 0; i < 90; i++) game.step(STEP);
  expect(game.danger).toBe(true);
  expect(game.failed).toBe(false);
  Matter.Body.setPosition(body, { x: 200, y: WARNING_Y + 20 });
  game.step(STEP);
  expect(game.danger).toBe(false);
  Matter.Body.setPosition(body, { x: 200, y: WARNING_Y - 20 });
  for (let i = 0; i < 119; i++) game.step(STEP);
  expect(game.failed).toBe(false);
  for (let i = 0; i < 3; i++) game.step(STEP);
  expect(game.failed).toBe(true);
  expect(game.drop()).toBe(false);
  game.dispose();
});
