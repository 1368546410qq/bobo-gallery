import { expect, it } from "vitest";
import { createMergePhysics } from "../../components/play/merge/physics";
import { createNinjaSimulation } from "../../components/play/ninja/simulation";
import { createRunner } from "../../components/play/runner/simulation";
import { hashSeed, playDate, seededRandom, validScorePeriod } from "./random";

it("uses the Shanghai midnight boundary and rejects expired challenge periods", () => {
  const now = Date.parse("2026-12-13T16:00:00Z");
  expect(playDate(now - 1)).toBe("2026-12-13");
  expect(validScorePeriod("merge-daily", "2026-12-14", now)).toBe(true);
  expect(validScorePeriod("merge-daily", "2026-12-13", now)).toBe(false);
  expect(validScorePeriod("merge", "2026-12-14", now)).toBe(false);
});

it("reproduces gameplay sequences in all three simulations", () => {
  function run(seed: number) {
    const rng = () => seededRandom(seed);
    const merge = createMergePhysics(8, rng());
    const ninja = createNinjaSimulation("ninja-classic", { width: 720, height: 1280 }, 4, rng());
    const runner = createRunner("endless", rng());
    const drops = [];
    for (let i = 0; i < 180; i++) {
      if (i % 35 === 0) {
        drops.push(merge.current);
        merge.aimAt(50 + i);
        merge.drop();
      }
      merge.step(1 / 60);
      ninja.step(1 / 60);
      runner.step(1 / 60);
    }
    const result = { drops, ninja: Array.from(ninja.targets, ({ x, y }) => [x, y]), runner: runner.pieces.map(({ chunk }) => chunk.id) };
    merge.dispose();
    return result;
  }
  const seed = hashSeed("daily:2026-12-14");
  expect(run(seed)).toEqual(run(seed));
  expect(run(seed)).not.toEqual(run(seed + 1));
});
