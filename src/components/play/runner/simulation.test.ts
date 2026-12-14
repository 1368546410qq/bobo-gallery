import { expect, it } from "vitest";
import { hashSeed, seededRandom } from "@/lib/play/random";
import { CHUNK_LENGTH, ENDLESS_MAX_SPEED, STAGE_IDS, STAGES, endlessPool, endlessSpeed, endlessStage, selectChunk, type Chunk } from "./course";
import { recordRunnerTasks, runnerDailyTasks } from "./dailyTasks";
import { canPassChunk, createRunner, planChunk } from "./simulation";
import { MOTION, REWARDS } from "./tuning";

type Run = ReturnType<typeof createRunner>;
const dt = 1 / 60;
function advance(game: Run, ticks: number) {
  for (let tick = 0; tick < ticks; tick++) game.step(dt);
}
function fixture(chunk: Chunk) {
  const game = createRunner(0, () => 0);
  game.pieces[0].chunk = chunk;
  return game;
}

it("keeps the first jump for 100 ms after walking off an edge", () => {
  for (const [ticks, jumps] of [[5, 1], [8, 2]]) {
    const game = fixture({ id: "gap", gaps: [{ x: 30, width: 150 }], coins: [] });
    game.player.x = 29;
    advance(game, ticks);
    game.action("jump");
    game.step(dt);
    expect(game.player.jumps).toBe(jumps);
  }
});

it("buffers a jump before landing and expires inputs outside the window", () => {
  for (const [altitude, launched] of [[16, true], [130, false]] as const) {
    const game = fixture({ id: "landing", coins: [] });
    Object.assign(game.player, { altitude, vy: -180, jumps: 2, coyote: 0 });
    game.action("jump");
    advance(game, 25);
    expect(game.player.altitude > 0).toBe(launched);
  }
});

it("cuts rising speed on release, scales the second jump by height, and accelerates falling", () => {
  const game = fixture({ id: "flight", coins: [] });
  game.action("jump");
  game.step(dt);
  const rising = game.player.vy;
  game.release("jump");
  expect(game.player.vy).toBeCloseTo(rising * 0.45);
  game.action("jump");
  game.step(dt);
  expect((game.player.vy + MOTION.gravity * dt) ** 2 / MOTION.jumpSpeed ** 2).toBeCloseTo(0.85);
  game.player.vy = -20;
  game.step(dt);
  expect(game.player.vy).toBeCloseTo(-20 - MOTION.gravity * 1.35 * dt);
});

it("holds a slide and safely extends a tap under an overhead obstacle, awarding +5 once", () => {
  const chunk = { id: "low", obstacles: [{ x: 140, width: 150, bottom: 30, height: 120, style: "beam" }], coins: [] } satisfies Chunk;
  const held = fixture(chunk);
  held.action("slide", true);
  advance(held, 52);
  expect(held.player.slideHeld).toBe(true);
  held.release("slide");
  expect(held.player.slideHeld).toBe(false);
  const tapped = fixture(chunk);
  tapped.action("slide");
  advance(tapped, 60);
  expect(tapped.finished).toBe(false);
  expect(tapped.player.slide).toBe(0);
  expect(tapped.summary()).toMatchObject({ nearMisses: 1, score: tapped.summary().distance + 5 });
  const standing = fixture(chunk);
  advance(standing, 25);
  expect(standing.finished).toBe(true);
  const exactlyTen = fixture({ ...chunk, obstacles: [{ ...chunk.obstacles[0], bottom: 31 }] });
  exactlyTen.action("slide");
  advance(exactlyTen, 60);
  expect(exactlyTen.summary().nearMisses).toBe(0);
});

it("launches at the pad edge and grants brief obstacle collision grace", () => {
  const game = fixture({
    id: "pad", pads: [{ x: 40, width: 25 }], coins: [],
    obstacles: [{ x: 45, width: 15, bottom: 0, height: 45, style: "rope" }],
  });
  advance(game, 6);
  expect(game.player.vy).toBe(MOTION.padLaunch);
  expect(game.player.padGrace).toBe(MOTION.padGrace);
  advance(game, 12);
  expect(game.finished).toBe(false);
  expect(game.player.padGrace).toBe(0);
});

const chunks = STAGES.flatMap(({ chunks, speed }) => chunks.map((chunk) => ({ chunk, speed })));

it.each(chunks)("can traverse $chunk.id at its authored speed and the endless speed cap", ({ chunk, speed }) => {
  expect(canPassChunk(chunk, speed)).toBe(true);
  expect(canPassChunk(chunk, ENDLESS_MAX_SPEED)).toBe(true);
});

it("makes every first-stage chunk passable with jump alone", () => {
  for (const chunk of STAGES[0].chunks) {
    expect(planChunk(chunk, STAGES[0].speed, 0, undefined, true), chunk.id).toBeDefined();
  }
});

it.each([0.65, 1.3, 1.95])("can traverse moving platforms with a %fs phase offset", (phase) => {
  for (const { chunk, speed } of chunks.filter(({ chunk }: { chunk: Chunk }) => chunk.platforms)) {
    expect(canPassChunk(chunk, speed, phase), chunk.id).toBe(true);
    expect(canPassChunk(chunk, ENDLESS_MAX_SPEED, phase), chunk.id).toBe(true);
  }
});

it("requires a slide under low beams, and preserves a second jump", () => {
  const game = createRunner(2);
  game.pieces[0].chunk = STAGES[2].chunks[1];
  for (let tick = 0; tick < 95; tick++) {
    if (tick === 38) game.action("slide");
    if (tick === 66 || tick === 82) game.action("jump");
    game.step(1 / 60);
  }
  expect(game.finished).toBe(false);
  expect(game.player.jumps).toBe(2);
  expect(game.player.altitude).toBeGreaterThan(100);
  const standing = createRunner(2);
  standing.pieces[0].chunk = STAGES[2].chunks[1];
  for (let tick = 0; tick < 48; tick++) standing.step(1 / 60);
  expect(standing.finished).toBe(true);
});

it.each(STAGE_IDS)("clears a complete seeded run of stage %i and awards stars", (course) => {
  const game = createRunner(course, () => 0.5);
  const speed = STAGES[course].speed;
  for (let start = 0; start < game.goal && !game.finished; start += CHUNK_LENGTH) {
    const piece = game.pieces.find((entry) => entry.start === start)!;
    // Test the generated layout without letting powerups change its traversal speed.
    piece.chunk = { ...piece.chunk, power: undefined };
    const plan = planChunk(piece.chunk, speed, game.elapsed, { ...game.player, x: game.player.x - start });
    expect(plan, piece.chunk.id).toBeDefined();
    for (let tick = 0; game.player.x < start + CHUNK_LENGTH && !game.finished; tick++) {
      const action = plan?.find((step) => step.tick === tick)?.action;
      if (action) game.action(action);
      game.step(dt);
    }
    expect(game.player.x, piece.chunk.id).toBeGreaterThanOrEqual(start + CHUNK_LENGTH);
  }
  expect(game.summary()).toMatchObject({ cleared: true, distance: STAGES[course].goal / 10 });
  expect(game.summary().stars).toBeGreaterThanOrEqual(1);
});

it.each(STAGE_IDS)("rotates the last five chunks and inserts breath sections on stage %i", (stage) => {
  const { chunks } = STAGES[stage];
  expect(chunks.length).toBeGreaterThanOrEqual(12);
  const history: string[] = [];
  for (let i = 0; i < 40; i++) {
    const chunk = selectChunk(chunks, i, history.slice(-5), () => 0);
    expect(history.slice(-5)).not.toContain(chunk.id);
    expect(chunk.tier === 0).toBe(i % 3 === 2);
    history.push(chunk.id);
  }
});

it("sets endless visual thresholds and adds 4% of base speed per kilometer up to the cap", () => {
  expect([1999, 2000, 4999, 5000].map(endlessStage)).toEqual([0, 1, 1, 2]);
  expect(endlessSpeed(1000)).toBe(420 * 1.04);
  expect(endlessSpeed(100_000)).toBe(ENDLESS_MAX_SPEED);
  expect(endlessPool(1999).map(({ id }) => id)).toEqual(STAGES[0].chunks.map(({ id }) => id));
  expect(endlessPool(2000).filter(({ id }) => id === "lamp")).toHaveLength(2);
  expect(endlessPool(2000).some(({ id }) => id === "lift")).toBe(false);
  expect(endlessPool(5000).filter(({ id }) => id === "lift")).toHaveLength(4);
  expect(endlessPool(5000).some(({ id }) => id === "display")).toBe(true);
});

it("restores the halfway checkpoint once and applies a star penalty", () => {
  const game = createRunner(0, () => 0);
  game.player.x = game.checkpointX - 2;
  for (const piece of game.pieces) piece.chunk = { ...piece.chunk, coins: [], power: undefined, obstacles: [] };
  game.step(dt);
  expect(game.events.checkpoint).toBe(true);
  game.player.altitude = -60;
  game.step(dt);
  expect(game.canContinue).toBe(true);
  game.continueFromCheckpoint();
  expect(game.player.x).toBe(game.goal / 2);
  expect(game.finished).toBe(false);
  expect(game.canContinue).toBe(false);
  game.player.x = game.goal - 2;
  game.step(dt);
  expect(game.summary()).toMatchObject({ cleared: true, continued: true, stars: 1 });
});

const coinStack = (count: number, altitude = 31): Chunk["coins"] =>
  Array.from({ length: count }, () => [10, altitude]);

it("raises combo tiers at 20, caps at ×5, and expires after 0.6s", () => {
  const nineteen = fixture({ id: "coins", coins: coinStack(19) });
  nineteen.step(dt);
  expect(nineteen.powers.comboTier).toBe(1);
  const game = fixture({ id: "coins", coins: coinStack(105) });
  game.step(dt);
  expect(game.powers).toMatchObject({ combo: 105, comboTier: 5 });
  expect(game.summary().score).toBe(19 * 5 + 20 * (10 + 15 + 20) + 26 * 25);
  advance(game, 36);
  expect(game.powers.combo).toBe(105);
  game.step(dt);
  expect(game.powers).toMatchObject({ combo: 0, comboTier: 1 });
  expect(game.summary().bestCombo).toBe(105);
});

it("charges manual boost, spends energy, magnetizes coins, and breaks obstacles for three seconds", () => {
  const game = fixture({
    id: "boost", coins: [...coinStack(20), [105, 85]],
    obstacles: [{ x: 90, width: 42, height: 55, bottom: 0, style: "plinth" }],
  });
  expect(game.activateBoost()).toBe(false);
  game.step(dt);
  expect(game.powers.energy).toBe(REWARDS.fullEnergy);
  expect(game.activateBoost()).toBe(true);
  expect(game.powers).toMatchObject({ boost: 3, energy: 0 });
  game.step(dt);
  expect(game.summary().coins).toBe(21);
  advance(game, 14);
  expect(game.summary()).toMatchObject({ boosts: 1, broken: 1 });
  expect(game.pieces[0].broken.has(0)).toBe(true);
  expect(game.activateBoost()).toBe(false);
  advance(game, 166);
  expect(game.powers.boost).toBe(0);
});

it("charges the boost pickup without activating it", () => {
  const game = fixture({ id: "charge", coins: [], power: { x: 12, altitude: 31, kind: "boost" } });
  game.step(dt);
  expect(game.powers).toMatchObject({ energy: REWARDS.fullEnergy, boost: 0 });
  expect(game.activateBoost()).toBe(true);
});

it("awards 300 and a one-hit shield for BOBO, consuming the shield on impact", () => {
  const game = fixture({ id: "letters", coins: [] });
  for (const value of "BOBO") {
    game.pieces[0].letter = { x: game.player.x + 6, altitude: 31, value, taken: false };
    game.step(dt);
  }
  expect(game.powers).toMatchObject({ shield: true, letters: "" });
  expect(game.summary()).toMatchObject({ bobo: 1, score: game.summary().distance + 300 });
  game.pieces[0].chunk = {
    id: "hit", coins: [], obstacles: [{ x: game.player.x + 9, width: 42, bottom: 0, height: 50, style: "plinth" }],
  };
  advance(game, 2);
  expect(game.powers.shield).toBe(false);
  expect(game.finished).toBe(false);
});

it("collects within 60 px of the partner and adds 10 px to the runner radius in solo and daily", () => {
  for (const [partner, daily, expected] of [
    [false, false, [0, 1]], [true, false, [0, 3]], [true, true, [0, 1]],
  ] as const) {
    const game = createRunner("endless", () => 0, { partner, daily });
    game.player.x = 303;
    game.pieces[0].chunk = { id: "radii", coins: [[310, 61], [349, 31], [352, 31], [201, 34], [199, 34]] };
    game.step(dt);
    expect([...game.pieces[0].collected]).toEqual(expected);
  }
});

it.each([[99, false, false], [100, true, false], [100, false, true]])(
  "requires %i earned coins, and availability is %s with daily=%s", (coins, available, daily) => {
    const game = createRunner("endless", () => 0, { daily: !!daily });
    game.pieces[0].chunk = { id: "revive", coins: coinStack(Number(coins)), gaps: [{ x: 75, width: 180 }] };
    advance(game, 30);
    expect(game.finished).toBe(true);
    expect(game.canRevive).toBe(available);
    game.revive();
    if (!available) { expect(game.finished).toBe(true); return; }
    expect(game.summary()).toMatchObject({ revived: true, coins: 100 });
    expect(game.powers).toMatchObject({ guard: 2, balance: 0 });
    expect(game.player.altitude).toBe(0);
    advance(game, 121);
    expect(game.powers.guard).toBe(0);
    game.player.altitude = -60;
    game.step(dt);
    expect(game.finished).toBe(true);
    expect(game.canRevive).toBe(false);
  },
);

it("seeds the daily course and tasks independently and records ordinary same-day results without stacking", () => {
  const period = "2026-12-14";
  const create = () => createRunner("endless", seededRandom(hashSeed(`runner:${period}`)), { daily: true });
  expect(create().pieces.map(({ chunk }) => chunk.id)).toEqual(create().pieces.map(({ chunk }) => chunk.id));
  const tasks = runnerDailyTasks(period);
  expect(runnerDailyTasks(period)).toEqual(tasks);
  expect(new Set(tasks.map(({ key }) => key)).size).toBe(3);
  const ordinary = { distance: 1200, coins: 80, boosts: 3 };
  const recorded = recordRunnerTasks(period, ordinary);
  expect(tasks.every(({ key, goal }) => recorded[key] >= goal)).toBe(true);
  expect(recordRunnerTasks(period, ordinary, recorded)).toEqual(recorded);
  const shortRound = { distance: 10, coins: 1, boosts: 0 };
  expect(recordRunnerTasks(period, shortRound, recorded)).toEqual(recorded);
  expect(recordRunnerTasks("2026-12-15", shortRound, recorded)).toMatchObject(shortRound);
});

it("can complete the highest daily goals in ordinary endless play", () => {
  const game = createRunner("endless", seededRandom(42));
  let activeChunk = -1, tick = 0;
  let plan: ReturnType<typeof planChunk>;
  while (!game.finished && game.summary().distance < 1500) {
    const piece = game.pieces.find(({ start }) => start <= game.player.x && game.player.x < start + CHUNK_LENGTH)!;
    if (piece.start !== activeChunk) {
      activeChunk = piece.start;
      tick = 0;
      plan = planChunk(piece.chunk, endlessSpeed((piece.start + CHUNK_LENGTH / 2) / 10), game.elapsed,
        { ...game.player, x: game.player.x - piece.start });
    }
    if (game.powers.energy === REWARDS.fullEnergy) game.activateBoost();
    const action = plan?.find((step) => step.tick === tick)?.action;
    if (action && game.powers.boost === 0) game.action(action);
    game.step(dt);
    tick++;
  }
  const ordinary = game.summary();
  expect(ordinary.distance).toBeGreaterThanOrEqual(1200);
  expect(ordinary.coins).toBeGreaterThanOrEqual(80);
  expect(ordinary.boosts).toBeGreaterThanOrEqual(3);
  expect(ordinary.score * 1000 / ordinary.timeMs).toBeLessThan(650);
});
