import { notFound } from "next/navigation";
import { PlayBar, playMeta } from "@/components/play/PlayUI";
import { GAMES, isGameId } from "@/lib/play/catalog";
import { getLeaderboard, playTestEnabled } from "@/lib/play/scores";
import { listPublicTags } from "@/lib/query";
import { getVisitor } from "@/lib/visitor";
import { getDailySet } from "@/lib/play/daily";
import { playDate } from "@/lib/play/random";
import { TestEntry } from "./test-entry";
import { MergeEntry } from "./merge-entry";
import { NinjaEntry } from "./ninja-entry";
import { RunnerEntry } from "./runner-entry";
import { TankEntry } from "./tank-entry";

export const dynamic = "force-dynamic";

export default async function PlayGamePage({ params, searchParams }: {
  params: Promise<{ game: string }>;
  searchParams: Promise<{ test?: string | string[]; set?: string | string[] }>;
}) {
  const [{ game }, search] = await Promise.all([params, searchParams]);
  if (!isGameId(game)) notFound();
  const test = game === "merge" && search.test === "1" && playTestEnabled();
  const merge = game === "merge" && !test;
  const ninja = game === "ninja";
  const shareCode = typeof search.set === "string" ? search.set : null;
  const visitor = await getVisitor();
  const entry = GAMES[game];
  const period = playDate();
  const daily = test || game === "tank" ? undefined : { period, chosen: getDailySet(game, period),
    board: getLeaderboard(`${game}-daily`, visitor?.id ?? null, undefined, period) };
  return (
    <>
      <PlayBar inside />
      <main data-play-game={game} className="mx-auto max-w-5xl space-y-4 px-4 py-4 sm:space-y-6 sm:px-8 sm:py-8">
        <header className="play-game-title space-y-2">
          {test && <p className={playMeta}>G1 · 框架测试</p>}
          <h1 className="font-serif text-3xl sm:text-4xl">{test ? "波波游乐场 · 测试台" : entry.name}</h1>
          <p className="text-sm text-bone-dim">{test ? "选一套波波，点击画布盖章。此成绩不计入正式榜单。" : entry.description}</p>
        </header>
        {test ? (
          <TestEntry
            key={shareCode ?? ""}
            shareCode={shareCode}
            tags={listPublicTags()}
            initialBoard={getLeaderboard("g1-test", visitor?.id ?? null)}
            named={Boolean(visitor)}
          />
        ) : merge ? (
          <MergeEntry key={shareCode ?? ""} shareCode={shareCode} tags={listPublicTags()} daily={daily}
            initialBoard={getLeaderboard("merge", visitor?.id ?? null)} named={Boolean(visitor)} />
        ) : ninja ? (
          <NinjaEntry key={shareCode ?? ""} shareCode={shareCode} tags={listPublicTags()} daily={daily}
            initialBoards={{
              "ninja-classic": getLeaderboard("ninja-classic", visitor?.id ?? null),
              "ninja-timed": getLeaderboard("ninja-timed", visitor?.id ?? null),
              "ninja-arcade": getLeaderboard("ninja-arcade", visitor?.id ?? null),
              "ninja-zen": { top: [], mine: null },
              "ninja-daily": daily?.board ?? { top: [], mine: null },
            }} named={Boolean(visitor)} />
        ) : game === "tank" ? (
          <TankEntry key={shareCode ?? ""} shareCode={shareCode} tags={listPublicTags()} named={Boolean(visitor)} />
        ) : (
          <RunnerEntry key={shareCode ?? ""} shareCode={shareCode} tags={listPublicTags()} daily={daily}
            initialBoard={getLeaderboard("runner-endless", visitor?.id ?? null)} named={Boolean(visitor)} />
        )}
      </main>
    </>
  );
}
