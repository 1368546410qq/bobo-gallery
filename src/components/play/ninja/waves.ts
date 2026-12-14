import { WAVES } from "./tuning";

export type Pattern = "scatter" | "fan" | "row" | "crossing" | "rapid" | "trap";
export const SPECIALS = ["pomegranate", "freeze", "frenzy", "double"] as const;
export type Special = (typeof SPECIALS)[number];
type Launch = { x: number; apexX: number; peak: number; delay: number };
export type WaveTarget = Launch & { pattern: Pattern; at: number; radius: number; angle: number; spin: number; asset: number; bomb: boolean; special?: Special };

const INTRO: Pattern[] = ["scatter", "fan"];
const MID: Pattern[] = [...INTRO, "row", "rapid"];
const LATE: Pattern[] = [...MID, "crossing"];
const ALL: Pattern[] = [...LATE, "trap"];

export function isBreather(seconds: number) {
  return seconds >= WAVES.breathEvery && seconds % WAVES.breathEvery < WAVES.breathSeconds;
}

export function createWaveDirector(random: () => number, fruitCount: number, allowBombs = true,
  specials: readonly Special[] = SPECIALS) {
  let nextWave = WAVES.first, nextSpecial = WAVES.specialFirst, specialIndex = Math.floor(random() * SPECIALS.length);
  let streamAt = 0, side = false;
  let pending: WaveTarget[] = [];

  function push(launch: Launch, pattern: Pattern, at: number, bomb = false, special?: Special) {
    pending.push({ ...launch, pattern, at,
      radius: special === "pomegranate" ? 61 : 39 + random() * 16,
      angle: random() * Math.PI * 2, spin: (random() - 0.5) * 4,
      asset: Math.floor(random() * fruitCount), bomb, special });
  }

  function makeWave(time: number, pattern: Pattern) {
    const size = random();
    const count = pattern === "fan" ? 3 + Math.floor(size * 3) :
      pattern === "row" ? 4 + Math.floor(size * 3) : pattern === "rapid" ? 3 :
      pattern === "trap" ? 5 : Math.min(8, 2 + Math.floor(time / 15) + Math.floor(size * 3));
    const hasBomb = allowBombs && time >= WAVES.bombGrace && (pattern === "trap" || random() < Math.min(0.48, 0.20 + time / 180));
    const total = count;
    const bombIndex = hasBomb && pattern !== "trap" ? Math.floor(random() * total) : -1;
    const specialSlot = specials.length > 0 && time >= nextSpecial ? (bombIndex === 0 ? 1 : 0) : -1;
    if (specialSlot >= 0) nextSpecial = time + WAVES.specialEvery;
    const mirrored = random() < 0.5;
    const rowPeak = 0.28 + random() * 0.14;

    for (let i = 0; i < total; i++) {
      const spread = i / (total - 1);
      const lane = 0.15 + spread * 0.7;
      const wobble = (random() - 0.5) * 0.1;
      let launch: Launch;
      switch (pattern) {
        case "fan":
          launch = { x: 0.5, apexX: lane, peak: 0.24 + Math.abs(spread - 0.5) * 0.29, delay: 0 };
          break;
        case "row":
          launch = { x: lane, apexX: lane, peak: rowPeak, delay: i * WAVES.rowDelaySeconds };
          break;
        case "crossing":
          launch = { x: i % 2 ? 0.81 : 0.19, apexX: i % 2 ? 0.38 - wobble : 0.62 + wobble,
            peak: 0.22 + spread * 0.26, delay: i * 0.065 };
          break;
        case "rapid":
          launch = { x: rowPeak, apexX: rowPeak, peak: 0.28 + wobble, delay: i * WAVES.rapidDelaySeconds };
          break;
        case "trap":
          launch = { x: 0.5 + (lane - 0.5) * 0.55, apexX: 0.5 + (lane - 0.5) * 0.83,
            peak: rowPeak, delay: 0 };
          break;
        case "scatter":
          launch = { x: lane + wobble, apexX: 0.5 + (lane - 0.5) * 0.8 + wobble, peak: 0.24 + random() * 0.23, delay: random() * 0.12 };
      }
      const at = time + launch.delay;
      if (isBreather(at)) continue;
      const special = i === specialSlot ? specials[specialIndex++ % specials.length] : undefined;
      push({ ...launch, x: mirrored ? 1 - launch.x : launch.x, apexX: mirrored ? 1 - launch.apexX : launch.apexX },
        pattern, at, pattern === "trap" ? hasBomb && i % 2 === 1 : i === bombIndex, special);
    }
  }

  return {
    advance(time: number, rate: number, finaleAt = Infinity, frenzy = false) {
      if (frenzy) {
        streamAt = Math.max(streamAt, time - WAVES.frenzyStreamSeconds);
        while (streamAt <= time + 1e-7) {
          side = !side;
          push({ x: side ? 0.12 : 0.88, apexX: side ? 0.62 : 0.38,
            peak: 0.25 + random() * 0.25, delay: 0 }, "crossing", streamAt);
          streamAt += WAVES.frenzyStreamSeconds;
        }
      }
      while (nextWave <= time + 1e-7) {
        if (isBreather(nextWave)) {
          if (!frenzy) push({ x: 0.5, apexX: 0.5, peak: 0.48, delay: 0 }, "scatter", nextWave);
          nextWave = Math.floor(nextWave / WAVES.breathEvery) * WAVES.breathEvery + WAVES.breathSeconds;
          continue;
        }
        const choices = nextWave < WAVES.unlock[0] ? INTRO : nextWave < WAVES.unlock[1] ? MID : allowBombs ? ALL : LATE;
        if (!frenzy) makeWave(nextWave, choices[Math.floor(random() * choices.length)]);
        const interval = Math.max(WAVES.minInterval, WAVES.interval - nextWave * WAVES.intervalRamp) / rate;
        if (nextWave >= finaleAt) nextWave += interval / WAVES.finaleRate;
        else if (nextWave + interval > finaleAt) nextWave = finaleAt + (nextWave + interval - finaleAt) / WAVES.finaleRate;
        else nextWave += interval;
      }
      const ready: WaveTarget[] = [], later: WaveTarget[] = [];
      for (const launch of pending) {
        if (frenzy && launch.bomb) continue;
        (launch.at <= time + 1e-7 ? ready : later).push(launch);
      }
      pending = later;
      return ready;
    },
  };
}
