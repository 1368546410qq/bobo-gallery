import { DRAW, MERGE } from "./tuning";

export type Power = "shake" | "pop" | "upgrade";
export const POWERS: readonly [Power, string, string][] = [
  ["shake", "震荡", "Q"], ["pop", "消除等级 1–3", "W"], ["upgrade", "升一级", "E"],
];

export function makeDraw(count: number, random: () => number) {
  const pool = Math.min(DRAW.pool, count);
  let drought = 0, run = 0, previous = -1;
  return () => {
    const sample = random();
    let level = Math.floor(sample * pool);
    // A full drought implies the previous draw was not level one, so this can never break the repeat cap.
    if (drought >= MERGE.maxDrought) level = 0;
    else if (pool > 1 && run === MERGE.maxRun && level === previous) {
      level = Math.floor(sample * (pool - 1));
      if (level >= previous) level++;
    }
    drought = level === 0 ? 0 : drought + 1;
    run = level === previous ? run + 1 : 1;
    previous = level;
    return level;
  };
}

export function createChain() {
  let size = 0, max = 0, last = -Infinity;
  return {
    get max() { return max; },
    get size() { return size; },
    expire(time: number, settled: boolean) {
      if (settled || time - last >= MERGE.chainWindow) size = 0;
    },
    push(time: number) {
      if (time - last >= MERGE.chainWindow) size = 0;
      last = time;
      size++;
      max = Math.max(max, size);
      return chainMultiplier(size);
    },
  };
}

export function chainMultiplier(size: number) {
  return Math.min(MERGE.chainCap, 1 + Math.max(0, size - 1) * MERGE.chainStep);
}
