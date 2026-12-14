import type { MergeStats } from "./program";
import { MERGE, type MergeMode } from "./tuning";

export const ACHIEVEMENTS = {
  firstMerge: "初次合成",
  chainFive: "单局达成五连锁",
  twentyMerges: "单局合成二十次",
  noPowerScore: "单局不用道具达到 3000 分",
  largest: "合成最高等级",
  doubleLargest: "融合两个最高等级",
  threePowers: "单局使用三次道具",
  zenClear: "禅意清场",
  daily: "完成今日挑战",
  dailyWeek: "连续七天完成今日挑战",
} as const;

type Achievement = keyof typeof ACHIEVEMENTS;
export type Progress = { rings: Record<string, number[]>; earned: Achievement[]; dailyPeriods: string[] };
const STORAGE_KEY = "bobo:play:merge:progress:v1";
const DAY_MS = 86_400_000;

export const ringKey = (ids: readonly string[]) => JSON.stringify(ids);

export function readProgress(fallback: Progress = { rings: {}, earned: [], dailyPeriods: [] }): Progress {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<Progress> | null;
    if (saved && saved.rings && Array.isArray(saved.earned)) return {
      rings: saved.rings,
      earned: saved.earned.filter((id) => Object.hasOwn(ACHIEVEMENTS, id)),
      dailyPeriods: Array.isArray(saved.dailyPeriods) ? saved.dailyPeriods : [],
    };
  } catch { /* Storage is optional. */ }
  return fallback;
}

export function saveProgress(update: (previous: Progress) => Progress, fallback: Progress) {
  const next = update(readProgress(fallback));
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* Storage is optional. */ }
  return next;
}

export function recordDiscovery(progress: Progress, key: string, level: number) {
  const ring = progress.rings[key] ?? [];
  if (ring.includes(level)) return progress;
  return { ...progress, rings: { ...progress.rings, [key]: [...ring, level] } };
}

function hasStreak(days: string[]) {
  let last = -Infinity, streak = 0;
  for (const day of days) {
    const date = Date.parse(`${day}T00:00:00Z`);
    streak = date - last === DAY_MS ? streak + 1 : 1;
    if (streak >= MERGE.streakDays) return true;
    last = date;
  }
  return false;
}

export function recordRound(progress: Progress, stats: MergeStats, mode: MergeMode, levels: number, score: number, period?: string) {
  const earned = new Set(progress.earned);
  let dailyPeriods = progress.dailyPeriods;
  if (stats.merges) earned.add("firstMerge");
  if (stats.maxChain >= MERGE.achievementChain) earned.add("chainFive");
  if (stats.merges >= MERGE.achievementMerges) earned.add("twentyMerges");
  if (score >= MERGE.achievementScore && stats.powers === 0 && stats.cleared === 0) earned.add("noPowerScore");
  if (stats.highest === levels - 1) earned.add("largest");
  if (stats.largest) earned.add("doubleLargest");
  if (stats.powers >= MERGE.achievementPowers) earned.add("threePowers");
  if (mode === "zen" && stats.cleared) earned.add("zenClear");
  if (mode === "daily" && stats.drops && period) {
    earned.add("daily");
    if (!dailyPeriods.includes(period)) dailyPeriods = [...dailyPeriods, period].sort();
    if (hasStreak(dailyPeriods)) earned.add("dailyWeek");
  }
  return { ...progress, earned: [...earned], dailyPeriods };
}
