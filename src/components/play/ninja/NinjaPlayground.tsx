"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MODE_LABELS, NINJA_MODES, PICKERS, type NinjaMode } from "@/lib/play/catalog";
import type { Leaderboard } from "@/lib/play/scores";
import { BoboPicker, type ChosenSet } from "../BoboPicker";
import { GameShell } from "../GameShell";
import { PlayResult } from "../PlayResult";
import { playButton, playMeta, ScoreBoard } from "../PlayUI";
import { makeNinjaProgram, type NinjaHud } from "./program";
import { TIMED_SECONDS } from "./simulation";
import "./ninja.css";

const PORTRAIT = { width: 720, height: 1280 };
const LANDSCAPE = { width: 1280, height: 720 };
const INITIAL_HUD: NinjaHud = { misses: 0, seconds: TIMED_SECONDS, combo: 0, blast: 0 };

function NinjaRound({ chosen, mode, board, named, repick, onScored }: {
  chosen: ChosenSet;
  mode: NinjaMode;
  board: Leaderboard;
  named: boolean;
  repick: () => void;
  onScored: (board: Leaderboard) => void;
}) {
  const [landscape, setLandscape] = useState(false);
  const [hud, setHud] = useState(INITIAL_HUD);
  const round = useRef<HTMLDivElement>(null);
  const program = useMemo(() => makeNinjaProgram(mode, PORTRAIT.width, PORTRAIT.height, setHud), [mode]);
  useEffect(() => {
    const query = matchMedia("(orientation: landscape)");
    const sync = () => setLandscape(query.matches);
    sync();
    round.current?.scrollIntoView({ block: "start", behavior: "instant" });
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  return (
    <div ref={round} className="scroll-mt-12">
      <GameShell chosen={chosen} program={program} field={landscape ? LANDSCAPE : PORTRAIT}
        best={board.mine?.score ?? null}
        hud={
          <div className={`flex min-h-5 items-center justify-between gap-3 ${playMeta}`}>
            <span role="status" className="text-vermilion">{hud.combo >= 3 ? `连切 ×${hud.combo}` : ""}</span>
            {mode === "ninja-timed" ? <span className="tabular-nums">剩余 {hud.seconds} 秒</span> :
              <span aria-label={`漏掉 ${hud.misses} / 3`} className="flex gap-2 text-base leading-none">
                {Array.from({ length: 3 }, (_, i) => <span key={i} aria-hidden="true" className={i < hud.misses ? "text-vermilion" : "text-bone-dim/55"}>✕</span>)}
              </span>}
          </div>
        }
        overlay={hud.blast > 0 ? <div key={hud.blast} aria-hidden="true" className="ninja-bomb-flash" /> : null}
        instructions="按住划动切开波波。用方向键瞄准、空格出刀。避开带引线的炸弹。"
        onRepick={repick}
        renderResult={(round, replay) => (
          <PlayResult mode={mode} chosen={chosen} round={round} named={named}
            replay={replay} repick={repick} onScored={onScored} />
        )}
      />
    </div>
  );
}

export default function NinjaPlayground({ shareCode, tags, initialBoards, named }: {
  shareCode: string | null;
  tags: { slug: string; name: string }[];
  initialBoards: Record<NinjaMode, Leaderboard>;
  named: boolean;
}) {
  const [mode, setMode] = useState<NinjaMode>("ninja-classic");
  const [chosen, setChosen] = useState<ChosenSet | null>(null);
  const [boards, setBoards] = useState<Partial<Record<NinjaMode, Leaderboard>>>({});
  const board = boards[mode] ?? initialBoards[mode];

  return (
    <>
      <div hidden={chosen !== null} className="space-y-5">
        <fieldset className="space-y-2">
          <legend className="mb-2 font-serif text-xl">选择模式</legend>
          <div className="flex gap-2">
            {NINJA_MODES.map((id) => (
              <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)}
                className={`${playButton} ${mode === id ? "border-vermilion" : ""}`}>{MODE_LABELS[id]}</button>
            ))}
          </div>
          <p className="text-sm text-bone-dim">
            {mode === "ninja-classic" ? "漏掉 3 个波波或切到炸弹，本局结束。" : "60 秒内尽量得分。漏掉不扣分，切到炸弹扣 10 分，最低 0 分。"}
          </p>
        </fieldset>
        <BoboPicker game="ninja" config={PICKERS.ninja} tags={tags} shareCode={shareCode} onChoose={setChosen} />
      </div>
      {chosen && <NinjaRound chosen={chosen} mode={mode} board={board} named={named}
        repick={() => setChosen(null)} onScored={(next) => setBoards((prev) => ({ ...prev, [mode]: next }))} />}
      <ScoreBoard title={`波波忍者 · ${MODE_LABELS[mode]}排行榜`} board={board} />
    </>
  );
}
