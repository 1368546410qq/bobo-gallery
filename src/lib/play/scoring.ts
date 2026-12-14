import { MODE_LABELS, type ScoreMode } from "./catalog";

export const SCORE_RULES: Record<ScoreMode, { maxScore: number; pointsPerSecond: number; maxMs: number }> = {
  merge: { maxScore: 300_000, pointsPerSecond: 2_400, maxMs: 3_600_000 },
  "ninja-classic": { maxScore: 300_000, pointsPerSecond: 500, maxMs: 3_600_000 },
  "ninja-timed": { maxScore: 9_000, pointsPerSecond: 150, maxMs: 60_000 },
  "ninja-arcade": { maxScore: 30_000, pointsPerSecond: 500, maxMs: 60_000 },
  "ninja-zen": { maxScore: 0, pointsPerSecond: 0, maxMs: 90_000 },
  "runner-endless": { maxScore: 1_500_000, pointsPerSecond: 650, maxMs: 3_600_000 },
  "merge-daily": { maxScore: 300_000, pointsPerSecond: 2_400, maxMs: 3_600_000 },
  "ninja-daily": { maxScore: 30_000, pointsPerSecond: 500, maxMs: 60_000 },
  "runner-daily": { maxScore: 1_500_000, pointsPerSecond: 650, maxMs: 3_600_000 },
  "g1-test": { maxScore: 100, pointsPerSecond: 20, maxMs: 300_000 },
};

export function isScoreMode(value: unknown): value is ScoreMode {
  return typeof value === "string" && Object.hasOwn(MODE_LABELS, value);
}

export function validScore(mode: unknown, score: unknown, durationMs: unknown): boolean {
  if (!isScoreMode(mode) || typeof score !== "number" || typeof durationMs !== "number" ||
      !Number.isSafeInteger(score) || !Number.isSafeInteger(durationMs)) return false;
  const rule = SCORE_RULES[mode];
  return durationMs > 0 && durationMs <= rule.maxMs && score >= 0 &&
    score <= rule.maxScore && score * 1000 <= rule.pointsPerSecond * durationMs;
}
