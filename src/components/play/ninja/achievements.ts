import type { NinjaMode } from "@/lib/play/catalog";
import { cutRate, type NinjaStats } from "./simulation";
import { ACHIEVEMENT_GOALS as GOALS } from "./tuning";

export const ACHIEVEMENT_STORAGE = "bobo:play:ninja:achievements:v1";

export const ACHIEVEMENTS = [
  { id: "first", label: "初试锋芒", requirement: "切开 1 个波波", earned: (s) => s.fruit >= 1 },
  { id: "six", label: "六连斩", requirement: `同一笔连切 ${GOALS.longCombo} 个`, earned: (s) => s.bestCombo >= GOALS.longCombo },
  { id: "critical", label: "正中靶心", requirement: `单局触发 ${GOALS.criticals} 次暴击`, earned: (s) => s.criticals >= GOALS.criticals },
  { id: "orchard", label: "满筐收获", requirement: `单局切开 ${GOALS.harvest} 个波波`, earned: (s) => s.fruit >= GOALS.harvest },
  { id: "precision", label: "刀不落空", requirement: `单局判定至少 ${GOALS.accuracyMinTargets} 个波波，切中率达 ${GOALS.accuracyPercent}%`,
    earned: (s) => s.fruit + s.missed >= GOALS.accuracyMinTargets && (cutRate(s) ?? 0) * 100 >= GOALS.accuracyPercent },
  { id: "survival", label: "从容到底", requirement: "经典模式生存 3 分钟",
    earned: (_, mode, round) => mode === "ninja-classic" && round.durationMs >= GOALS.classicSeconds * 1000 },
  { id: "comeback", label: "险中回稳", requirement: "经典模式恢复 1 次机会", earned: (s) => s.regained >= 1 },
  { id: "specials", label: "样样精通", requirement: "单局触发全部 4 种特殊波波", earned: (s) => Object.values(s.specials).every((count) => count > 0) },
  { id: "arcade", label: "街机高手", requirement: `街机模式单局达到 ${GOALS.arcadeScore.toLocaleString("en-US")} 分`,
    earned: (_, mode, round) => mode === "ninja-arcade" && round.score >= GOALS.arcadeScore },
  { id: "daily", label: "今日出刀", requirement: "完成今日挑战并切开 1 个波波", earned: (s, mode) => mode === "ninja-daily" && s.fruit >= 1 },
] satisfies { id: string; label: string; requirement: string; earned: (stats: NinjaStats, mode: NinjaMode, round: RoundSummary) => boolean }[];

type RoundSummary = { score: number; durationMs: number };

export function earnedAchievements(stats: NinjaStats, mode: NinjaMode, round: RoundSummary) {
  return ACHIEVEMENTS.filter(({ earned }) => earned(stats, mode, round)).map(({ id }) => id);
}

export function readAchievements(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(ACHIEVEMENT_STORAGE) ?? "[]");
    if (Array.isArray(saved)) return ACHIEVEMENTS.filter(({ id }) => saved.includes(id)).map(({ id }) => id);
  } catch { /* Storage is optional. */ }
  return [];
}

export function saveAchievements(ids: string[]) {
  try { localStorage.setItem(ACHIEVEMENT_STORAGE, JSON.stringify(ids)); } catch { /* Storage is optional. */ }
}
