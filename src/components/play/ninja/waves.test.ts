import { expect, it } from "vitest";
import { seededRandom } from "@/lib/play/random";
import { createWaveDirector, type WaveTarget } from "./waves";

function run(seed: number, allowBombs = true, finaleAt = Infinity) {
  const director = createWaveDirector(seededRandom(seed), 6, allowBombs);
  const launches: WaveTarget[] = [];
  for (let tick = 0; tick <= 5400; tick++) launches.push(...director.advance(tick / 60, 1, finaleAt));
  return launches;
}

it("replays identical launches, gates patterns and bombs, and respects every breather", () => {
  const launches = run(42);
  expect(launches).toEqual(run(42));
  expect(launches).not.toEqual(run(43));
  expect(new Set(launches.map(({ pattern }) => pattern))).toEqual(new Set(["scatter", "fan", "row", "crossing", "rapid", "trap"]));
  expect(launches.every(({ at, pattern, bomb, asset }) =>
    (at >= 6 || !bomb) && (at >= 15 || ["scatter", "fan"].includes(pattern)) &&
    (at >= 45 || !["trap", "crossing"].includes(pattern)) && asset < 6,
  )).toBe(true);
  const breathing = launches.filter(({ at }) => at >= 30 && at % 30 < 2.5);
  expect(breathing.length).toBeGreaterThan(0);
  expect(breathing.every(({ bomb, peak }) => !bomb && peak === 0.48)).toBe(true);
  expect(launches.some(({ bomb }) => bomb)).toBe(true);
  expect(run(42, false).every(({ bomb }) => !bomb)).toBe(true);
});

it("uses normal pacing until the arcade finale and increases the wave rate by 50%", () => {
  const launches = (finaleAt: number) => createWaveDirector(() => 0.75, 6, false).advance(59.99, 1, finaleAt);
  const before = run(42).filter(({ at }) => at < 50);
  expect(run(42, true, 50).filter(({ at }) => at < 50)).toEqual(before);
  const final = launches(50).filter(({ at }) => at >= 51);
  const base = launches(Infinity).filter(({ at }) => at >= 51);
  // The fixed random value selects crossing after 15 s. Its first lane has no delay.
  const times = (list: WaveTarget[]) => list.filter(({ delay }) => delay === 0).map(({ at }) => at);
  const [a, b] = times(final), [c, d] = times(base);
  expect((d - c) / (b - a)).toBeCloseTo(1.5, 1);
});

it("alternates extra fruit from both sides and emits no bombs during frenzy", () => {
  const director = createWaveDirector(seededRandom(12), 6);
  director.advance(7, 1);
  const frenzy = [7.05, 7.25, 7.5, 7.75].flatMap((time) => director.advance(time, 1.75, Infinity, true));
  expect(frenzy.every(({ bomb }) => !bomb)).toBe(true);
  const stream = frenzy.filter(({ pattern }) => pattern === "crossing");
  expect(stream.map(({ x }) => x)).toEqual([0.12, 0.88, 0.12, 0.88, 0.12]);
});
