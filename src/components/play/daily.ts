import type { GameId } from "@/lib/play/catalog";
import type { DailySet } from "@/lib/play/daily";
import { hashSeed, seededRandom } from "@/lib/play/random";
import type { Leaderboard } from "@/lib/play/scores";

export type DailyGame = { period: string; chosen: DailySet | null; board: Leaderboard };

export function dailyChallenge(game: GameId, period: string) {
  return { period, random: () => seededRandom(hashSeed(`${game}:${period}`)) };
}
