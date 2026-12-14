import { hashSeed, seededRandom } from "@/lib/play/random";
import type { RunnerSummary } from "./simulation";
import { DAILY_GOALS } from "./tuning";

export function runnerDailyTasks(period: string) {
  const random = seededRandom(hashSeed(`runner:tasks:${period}`));
  const choose = (options: readonly number[]) => options[Math.floor(random() * options.length)];
  return [
    { key: "distance", label: "距离（米）", goal: choose(DAILY_GOALS.distance) },
    { key: "coins", label: "金币", goal: choose(DAILY_GOALS.coins) },
    { key: "boosts", label: "冲刺", goal: choose(DAILY_GOALS.boosts) },
  ] as const satisfies readonly { key: keyof RunnerSummary; label: string; goal: number }[];
}

export type DailyProgress = { period: string } & Pick<RunnerSummary, "distance" | "coins" | "boosts">;

export function recordRunnerTasks(period: string, summary: Omit<DailyProgress, "period">, previous?: DailyProgress): DailyProgress {
  const today = previous?.period === period ? previous : undefined;
  return {
    period,
    distance: Math.max(today?.distance ?? 0, summary.distance),
    coins: Math.max(today?.coins ?? 0, summary.coins),
    boosts: Math.max(today?.boosts ?? 0, summary.boosts),
  };
}
