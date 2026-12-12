import { expect, it } from "vitest";
import Matter from "matter-js";
import { createMergePhysics, levelRadii, WARNING_Y, WIDTH } from "./physics";

const STEP = 1 / 60;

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
  expect([...game.balls.values()].map((b) => b.level).sort()).toEqual([0, 1]);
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
