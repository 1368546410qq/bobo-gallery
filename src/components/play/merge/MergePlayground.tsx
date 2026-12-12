"use client";

import { useMemo, useState } from "react";
import { PICKERS } from "@/lib/play/catalog";
import type { Leaderboard } from "@/lib/play/scores";
import { BoboPicker, type ChosenSet } from "../BoboPicker";
import { GameShell } from "../GameShell";
import { PlayResult } from "../PlayResult";
import { playMeta, ScoreBoard } from "../PlayUI";
import { makeMergeProgram, type MergeHud } from "./program";

function RoundHud({ chosen, hud }: { chosen: ChosenSet; hud: MergeHud }) {
  const items = chosen.items;
  const next = items[hud.next];
  return (
    <div className="mx-auto flex w-full max-w-[400px] items-start justify-between gap-3">
      <div>
        <p className={playMeta}>合成记录 <span className="tabular-nums">{hud.highest < 0 ? "—" : `${hud.highest + 1} / ${items.length}`}</span></p>
        <ol aria-label="已合成等级" className="mt-2 flex flex-wrap gap-1">
          {items.map((item, index) => (
            <li key={item.id} aria-label={`等级 ${index + 1} ${index <= hud.highest ? "已点亮" : "未点亮"}`}
              title={`等级 ${index + 1} · ${item.name}`}
              className={`grid size-5 place-items-center overflow-hidden rounded-full border text-[9px] ${index <= hud.highest ? "border-vermilion text-bone" : "border-hair text-bone-dim opacity-45"}`}>
              {item.thumb ? <img src={item.thumb} alt="" className="size-full object-cover" /> : index + 1}
            </li>
          ))}
        </ol>
        {hud.warning && <p role="status" className="mt-1 text-xs text-vermilion">波波越过警戒线</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2 text-right">
        <p className={playMeta}>下一个<br />等级 {hud.next + 1}</p>
        <span className="grid size-9 place-items-center overflow-hidden rounded-full border border-hair text-xs">
          {next?.thumb ? <img src={next.thumb} alt={next.name} className="size-full object-cover" /> : hud.next + 1}
        </span>
      </div>
    </div>
  );
}

export default function MergePlayground({ shareCode, tags, initialBoard, named }: {
  shareCode: string | null;
  tags: { slug: string; name: string }[];
  initialBoard: Leaderboard;
  named: boolean;
}) {
  const [chosen, setChosen] = useState<ChosenSet | null>(null);
  const [hud, setHud] = useState<MergeHud | null>(null);
  const [board, setBoard] = useState<Leaderboard | null>(null);
  const currentBoard = board ?? initialBoard;
  const program = useMemo(() => makeMergeProgram(setHud), []);

  function repick() {
    setChosen(null);
    setHud(null);
  }

  return (
    <>
      <div hidden={chosen !== null}>
        <BoboPicker game="merge" config={PICKERS.merge} tags={tags} shareCode={shareCode} onChoose={setChosen} />
      </div>
      {chosen && (
        <GameShell chosen={chosen} program={program} best={currentBoard.mine?.score ?? null}
          hud={hud && <RoundHud chosen={chosen} hud={hud} />}
          instructions="拖动瞄准，松开投放。键盘用 ← → 瞄准，空格投放。"
          onRepick={repick}
          renderResult={(round, replay) => (
            <PlayResult mode="merge" chosen={chosen} round={round} named={named} replay={replay}
              repick={repick} onScored={setBoard} />
          )}
        />
      )}
      <ScoreBoard title="合成大波波排行榜" board={currentBoard} />
    </>
  );
}
