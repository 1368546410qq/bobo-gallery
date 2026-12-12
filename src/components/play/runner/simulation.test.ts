import { expect, it } from "vitest";
import { ENDLESS_MAX_SPEED, STAGE_IDS, STAGES, type Chunk } from "./course";
import { canPassChunk, createRunner } from "./simulation";

const chunks = STAGES.flatMap(({ chunks, speed }) => chunks.map((chunk) => ({ chunk, speed })));

it.each(chunks)("can traverse $chunk.id at its authored speed and the endless speed cap", ({ chunk, speed }) => {
  expect(canPassChunk(chunk, speed)).toBe(true);
  expect(canPassChunk(chunk, ENDLESS_MAX_SPEED)).toBe(true);
});

it.each([0.65, 1.3, 1.95])("can traverse moving platforms with a %fs phase offset", (phase) => {
  for (const chunk of STAGES[2].chunks.filter((entry: Chunk) => entry.platforms)) {
    expect(canPassChunk(chunk, STAGES[2].speed, phase)).toBe(true);
  }
});

it("requires a slide under low beams, and preserves a second jump", () => {
  const game = createRunner(2, () => 0.5);
  for (let tick = 0; tick < 95; tick++) {
    if (tick === 38) game.action("slide");
    if (tick === 66 || tick === 82) game.action("jump");
    game.step(1 / 60);
  }
  expect(game.finished).toBe(false);
  expect(game.player.jumps).toBe(2);
  expect(game.player.altitude).toBeGreaterThan(100);
  const standing = createRunner(2, () => 0.5);
  for (let tick = 0; tick < 48; tick++) standing.step(1 / 60);
  expect(standing.finished).toBe(true);
});

const traversal: Record<string, readonly (readonly [number, "jump" | "slide"])[]> = {
  display: [[385, "jump"]],
  ropes: [[320, "jump"], [769, "jump"]],
  plinths: [[328, "jump"], [680, "jump"]],
  lamp: [[370, "slide"], [695, "jump"]],
  "storeroom-gap": [[420, "jump"]],
  beam: [[260, "jump"], [720, "slide"]],
  lift: [[390, "jump"], [590, "jump"], [820, "jump"]],
  "roof-beam": [[270, "slide"], [580, "jump"], [790, "jump"]],
  "roof-crossing": [[325, "jump"], [530, "jump"], [760, "slide"]],
};

it.each(STAGE_IDS)("clears a complete seeded run of stage %i and awards stars", (course) => {
  const game = createRunner(course, () => 0.5);
  const input = new Set<number>();
  for (let tick = 0; tick < 1200 && !game.finished; tick++) {
    for (const { start, chunk } of game.pieces) {
      for (const [x, action] of traversal[chunk.id]) {
        const at = start + x;
        if (game.player.x >= at && !input.has(at)) {
          input.add(at);
          game.action(action);
        }
      }
    }
    game.step(1 / 60);
  }
  expect(game.summary()).toMatchObject({ cleared: true, distance: STAGES[course].goal / 10 });
  expect(game.summary().stars).toBeGreaterThanOrEqual(1);
});
