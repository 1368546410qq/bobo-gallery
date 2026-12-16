import Link from "next/link";
import { BarSep, TopBar } from "@/components/site/TopBar";
import type { Leaderboard } from "@/lib/play/scores";

export const playButton = "inline-flex min-h-9 items-center justify-center border border-hair px-3 py-1.5 text-sm text-bone hover:border-bone-dim disabled:opacity-40";
export const playField = "min-h-9 min-w-0 border border-hair bg-ink px-2 py-1.5 text-sm text-bone";
export const playMeta = "font-mono-label text-[11px] tracking-widest text-bone-dim";

export function PlayBar({ inside = false }: { inside?: boolean }) {
  return (
    <TopBar>
      <Link href="/" className="font-serif text-[13px] tracking-widest text-bone">波波陈列室</Link>
      <BarSep />
      {inside ? <Link href="/play" className="bar-quiet">游乐场</Link> : <span className="bar-quiet">游乐场</span>}
    </TopBar>
  );
}

export function ScoreBoard({ title, board }: { title: string; board: Leaderboard }) {
  return (
    <details className="space-y-2 border-t border-hair py-3 text-sm">
      <summary className="cursor-pointer">{title}</summary>
      <p className={playMeta}>我的最好成绩：{board.mine ? `${board.mine.score} 分 · 第 ${board.mine.rank} 名` : "—"}</p>
      {board.top.length ? (
        <ol aria-label={`${title}前 20 名`} className="space-y-1">
          {board.top.map(({ rank, name, score, assisted }) => (
            <li key={rank} className="flex items-baseline justify-between gap-4 text-sm">
              <span className="min-w-0 break-all"><span className={playMeta}>№{rank} </span>{name}
                {assisted && <span title="辅助模式" className="ml-2 border border-hair px-1 text-xs text-bone-dim">辅</span>}
              </span>
              <span className="shrink-0 tabular-nums">{score}</span>
            </li>
          ))}
        </ol>
      ) : <p className="text-sm text-bone-dim">暂无成绩。</p>}
    </details>
  );
}
