"use server";

import { createHash, randomUUID } from "node:crypto";
import { getDb } from "../db/client";
import { gameScores } from "../db/schema";
import { arePublicItems } from "../query";
import { consume } from "../ratelimit";
import { getVisitor } from "../visitor";
import { PICKERS, TEST_PICKER } from "./catalog";
import { getLeaderboard, playTestEnabled, type Leaderboard } from "./scores";
import { validScore } from "./scoring";
import { decodeSet, encodeSet, fitsPicker, selections } from "./share";
import { getDailySet } from "./daily";
import { playDate, validScorePeriod } from "./random";

const PUBLIC_GAME_BY_MODE = {
  merge: "merge",
  "ninja-classic": "ninja",
  "ninja-arcade": "ninja",
  "runner-endless": "runner",
  "merge-daily": "merge",
  "ninja-daily": "ninja",
  "runner-daily": "runner",
} as const;

export type SubmitScoreResult =
  | { ok: true; board: Leaderboard; newRecord: boolean }
  | { ok: false; message: string; needsName?: boolean };

export async function submitGameScore(
  mode: string, score: number, durationMs: number, code: string, period?: string, assisted = false,
): Promise<SubmitScoreResult> {
  const publicMode = mode as keyof typeof PUBLIC_GAME_BY_MODE;
  const expectedSet = Object.hasOwn(PUBLIC_GAME_BY_MODE, publicMode) ? PUBLIC_GAME_BY_MODE[publicMode] : null;
  const test = mode === "g1-test" && playTestEnabled();
  if (!expectedSet && !test) return { ok: false, message: "此模式尚未开放。" };
  const game = test ? "g1-test" : publicMode;
  const now = Date.now();
  const today = playDate(now);
  const daily = game.endsWith("-daily");
  if (!validScorePeriod(game, period, now)) return { ok: false, message: "今日挑战已换期，请刷新页面。" };
  const setGame = expectedSet ?? "merge";
  const picker = test ? TEST_PICKER : PICKERS[setGame];
  const visitor = await getVisitor();
  if (!visitor) return { ok: false, needsName: true, message: "先起一个名字，再提交成绩。" };
  if (!consume(`game-score:${visitor.id}`, 10, 60_000).allowed) {
    return { ok: false, message: "提交太频繁，请稍后再试。" };
  }
  const set = decodeSet(code);
  if (!validScore(game, score, durationMs) || !set || set.game !== setGame ||
      !fitsPicker(set, picker) || !arePublicItems(selections(set).map(({ id }) => id))) {
    return { ok: false, message: "成绩或所用标本无效，请检查选图后再试。" };
  }
  if (daily) {
    const approved = getDailySet(setGame, today);
    if (!approved || encodeSet(approved.set) !== encodeSet(set)) return { ok: false, message: "请使用今日挑战指定标本。" };
  }

  const setHash = createHash("sha256").update(encodeSet(set)).digest("hex");
  return getDb().transaction((db) => {
    const previous = getLeaderboard(game, visitor.id, db, today).mine;
    db.insert(gameScores).values({
      id: randomUUID(), game, visitorId: visitor.id, score, setHash, durationMs, createdAt: Date.now(), period, assisted: assisted === true,
    }).run();
    return { ok: true, board: getLeaderboard(game, visitor.id, db, today), newRecord: !previous || score > previous.score };
  });
}
