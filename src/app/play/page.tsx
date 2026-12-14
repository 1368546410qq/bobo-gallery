import type { Metadata } from "next";
import Link from "next/link";
import { PlayBar, playMeta } from "@/components/play/PlayUI";
import { GAME_IDS, GAMES, MODE_LABELS } from "@/lib/play/catalog";
import { getLeaderboard } from "@/lib/play/scores";
import { getVisitor } from "@/lib/visitor";

export const metadata: Metadata = { title: "游乐场" };
export const dynamic = "force-dynamic";

export default async function PlayPage() {
  const visitor = await getVisitor();
  return (
    <>
      <PlayBar />
      <main className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-8 sm:py-16">
        <header className="space-y-3">
          <p className={playMeta}>BOBO · PLAY</p>
          <h1 className="font-serif text-4xl sm:text-6xl">波波游乐场</h1>
          <p className="text-bone-dim">从陈列柜选几件标本，带它们去玩。</p>
        </header>
        <div className="grid gap-4 sm:grid-cols-2">
          {GAME_IDS.map((id) => (
            <Link key={id} href={"/play/" + id} prefetch={false} className={"play-card play-card-" + id} aria-label={"进入" + GAMES[id].name}>
              <div className="play-card-art" aria-hidden="true"><i /><i /><i /></div>
              <h2 className="font-serif text-3xl">{GAMES[id].name}</h2>
              <p className="min-h-12 text-sm leading-relaxed text-bone-dim">{GAMES[id].description}</p>
              {GAMES[id].modes.map((mode) => {
                const { mine, top: [best] } = getLeaderboard(mode, visitor?.id ?? null);
                return (
                  <div key={mode} className="space-y-1 border-t border-hair pt-3 text-xs text-bone-dim">
                    {GAMES[id].modes.length > 1 && <div className={playMeta}>{MODE_LABELS[mode]}</div>}
                    <dl className="space-y-1">
                      <div className="flex justify-between gap-2"><dt>我的最高分</dt><dd>{mine?.score ?? "—"}</dd></div>
                      <div className="flex justify-between gap-2"><dt>全站最高分</dt><dd>{best ? `${best.score} · ${best.name}` : "—"}</dd></div>
                    </dl>
                  </div>
                );
              })}
              <span className="play-card-enter">进入游戏 <span aria-hidden="true">↗</span></span>
            </Link>
          ))}
        </div>
      </main>
    </>
  );
}
