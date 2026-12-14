import { desc, eq, sql } from "drizzle-orm";
import { getDb, type Db } from "../db/client";
import { gameScores, visitors } from "../db/schema";
import type { ScoreMode } from "./catalog";
import { playDate } from "./random";

export const playTestEnabled = () => process.env.BOBO_PLAY_TEST === "1";

export type ScoreLine = { rank: number; name: string; score: number; assisted?: boolean };
export type Leaderboard = { top: ScoreLine[]; mine: ScoreLine | null };

/** A visitor's best score wins; equal scores are ordered by first achievement, then id. */
export function getLeaderboard(game: ScoreMode, viewerId: string | null, db: Db = getDb(), period = playDate()): Leaderboard {
  const periodFilter = game.endsWith("-daily") ? sql`period = ${period}` : sql`period is null`;
  const lines = db.all<ScoreLine & { own: 0 | 1 }>(sql`
    with best as (
      select visitor_id, score, created_at, id, assisted,
        row_number() over (partition by visitor_id order by score desc, created_at, id) as attempt
      from ${gameScores} where game = ${game} and ${periodFilter}
    ), ranked as (
      select visitor_id, score, assisted, row_number() over (order by score desc, created_at, id) as rank
      from best where attempt = 1
    )
    select r.rank, v.name, r.score, r.assisted, case when r.visitor_id = ${viewerId} then 1 else 0 end as own
    from ranked r join ${visitors} v on v.id = r.visitor_id
    where r.rank <= 20 or r.visitor_id = ${viewerId}
    order by r.rank
  `);
  const top: ScoreLine[] = [];
  let mine: ScoreLine | null = null;
  for (const { own, assisted, ...row } of lines) {
    const line = assisted ? { ...row, assisted: true } : row;
    if (line.rank <= 20) top.push(line);
    if (own) mine = line;
  }
  return { top, mine };
}

export function listVisitorScores(visitorId: string) {
  return getDb().select().from(gameScores).where(eq(gameScores.visitorId, visitorId))
    .orderBy(desc(gameScores.createdAt), desc(gameScores.id)).all();
}
