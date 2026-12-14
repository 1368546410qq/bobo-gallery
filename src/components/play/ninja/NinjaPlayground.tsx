"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MODE_LABELS, NINJA_MODES, PICKERS, type NinjaMode } from "@/lib/play/catalog";
import type { Leaderboard } from "@/lib/play/scores";
import { BoboPicker, type ChosenSet } from "../BoboPicker";
import { GameShell, type RoundResult } from "../GameShell";
import { PlayResult } from "../PlayResult";
import { playButton, playMeta, ScoreBoard } from "../PlayUI";
import { makeNinjaProgram, type NinjaHud } from "./program";
import { cutRate, roundSeconds, type NinjaStats } from "./simulation";
import { POWERUPS } from "./draw";
import { ACHIEVEMENTS, earnedAchievements, readAchievements, saveAchievements } from "./achievements";
import { dailyChallenge, type DailyGame } from "../daily";
import { MODES, SCORING, WAVES } from "./tuning";
import { SPECIALS } from "./waves";

const PORTRAIT = { width: 720, height: 1280 };
const LANDSCAPE = { width: 1280, height: 720 };
const EMPTY_BOARD: Leaderboard = { top: [], mine: null };
type SelectableMode = (typeof NINJA_MODES)[number];
const MODE_DESCRIPTION: Record<SelectableMode, string> = {
  "ninja-classic": `漏掉 ${SCORING.maxMisses} 个普通波波或切到炸弹即结束。每得 ${SCORING.regainEvery} 分补回一次已失去的机会。`,
  "ninja-arcade": `${MODES.arcadeSeconds} 秒冲分，最后 ${WAVES.finaleSeconds} 秒加快出场。切到炸弹扣 ${SCORING.bombPenalty} 分。`,
  "ninja-zen": `${MODES.zenSeconds} 秒自由练习，无炸弹、无排行榜。`,
};

function NinjaAchievements({ unlocked }: { unlocked: readonly string[] }) {
  return (
    <details className="space-y-2 border border-hair p-3">
      <summary className="cursor-pointer text-sm">忍者成就 · {unlocked.length} / {ACHIEVEMENTS.length}</summary>
      <ul className="grid gap-2 sm:grid-cols-2">
        {ACHIEVEMENTS.map(({ id, label, requirement }) => {
          const earned = unlocked.includes(id);
          return <li key={id} className={earned ? "text-sm" : "text-sm text-bone-dim"}>
            <span aria-label={earned ? "已解锁" : "未解锁"} className={earned ? "text-vermilion" : ""}>{earned ? "◆" : "◇"}</span>
            {" "}{label}<small className="ml-2 text-bone-dim">{requirement}</small>
          </li>;
        })}
      </ul>
    </details>
  );
}

function NinjaResult({ chosen, mode, stats, round, named, replay, repick, onScored, onAchievements }: {
  chosen: ChosenSet; mode: NinjaMode; stats: NinjaStats;
  round: RoundResult; named: boolean;
  replay: () => void; repick: () => void; onScored: (board: Leaderboard) => void;
  onAchievements: (ids: string[]) => void;
}) {
  const [unlocked] = useState(() => [...new Set([...readAchievements(), ...earnedAchievements(stats, mode, round)])]);
  useEffect(() => {
    saveAchievements(unlocked);
    onAchievements(unlocked);
  }, [onAchievements, unlocked]);

  const favorite = stats.byAsset.reduce((best, count, i) => count > (stats.byAsset[best] ?? 0) ? i : best, -1);
  const favoriteId = chosen.set.slots[favorite]?.id;
  const item = chosen.items.find(({ id }) => id === favoriteId);
  const accuracy = cutRate(stats);
  const zen = mode === "ninja-zen";
  return (
    <PlayResult mode={zen ? undefined : mode} chosen={chosen} round={zen ? { ...round, newRecord: false } : round} named={named}
      replay={replay} repick={repick} onScored={onScored}
      stats={[
        ["切开波波", stats.fruit], ["最长连切", stats.bestCombo], ["暴击", stats.criticals],
        ["漏掉波波", stats.missed], ["切到炸弹", stats.bombs],
        ["切中率", accuracy === null ? "—" : <span title="切开数 ÷（切开数 + 漏掉数）">{(accuracy * 100).toFixed(1)}%</span>],
        ...SPECIALS.map((kind) => [POWERUPS[kind].label, kind === "pomegranate"
          ? `${stats.specials[kind]} 个 · ${stats.pomegranateSlices} 划` : stats.specials[kind]] as const),
        ["最常切", item ? <a className="underline hover:text-vermilion" href={`/#plate-${encodeURIComponent(item.id)}`}>
          {item.name} · {stats.byAsset[favorite]} 次
        </a> : "—"],
      ]}
      details={<NinjaAchievements unlocked={unlocked} />} />
  );
}

function NinjaRound({ chosen, mode, board, named, repick, onScored, onAchievements, period }: {
  chosen: ChosenSet;
  mode: NinjaMode;
  board: Leaderboard;
  named: boolean;
  period?: string;
  repick: () => void;
  onScored: (board: Leaderboard) => void;
  onAchievements: (ids: string[]) => void;
}) {
  const [landscape, setLandscape] = useState(false);
  const [hud, setHud] = useState<NinjaHud>({ misses: 0, seconds: roundSeconds(mode) ?? 0, combo: 0, powerups: [] });
  const round = useRef<HTMLDivElement>(null);
  const stats = useRef<NinjaStats>(null);
  const program = useMemo(() => makeNinjaProgram(mode, PORTRAIT.width, PORTRAIT.height, setHud, (value) => {
    stats.current = value;
  }), [mode]);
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
        challenge={period ? dailyChallenge("ninja", period) : undefined}
        trails={["", "red", "stars", "gold"]}
        best={board.mine?.score ?? null}
        hud={
          <div className={`flex min-h-5 flex-wrap items-center justify-between gap-3 ${playMeta}`}>
            <span role="status" className="text-vermilion">{hud.combo >= SCORING.comboStart ? `连切 ×${hud.combo}` : ""}</span>
            {hud.powerups.length > 0 && <ul aria-label="增益" className="flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
              {hud.powerups.map(({ kind, seconds, progress }) => {
                const { label, color } = POWERUPS[kind];
                return <li key={kind} className="min-w-16" style={{ color }}>
                  {label} {seconds} 秒
                  <span aria-hidden="true" className="mt-1 block h-0.5 bg-hair">
                    <span className="block h-full origin-left bg-current" style={{ transform: `scaleX(${progress})` }} />
                  </span>
                </li>;
              })}
            </ul>}
            {mode !== "ninja-classic" ? <span className="tabular-nums">剩余 {hud.seconds} 秒</span> :
              <span aria-label={`剩余 ${SCORING.maxMisses - hud.misses} 次机会`} className="flex gap-2 text-base leading-none">
                {Array.from({ length: SCORING.maxMisses }, (_, i) => <span key={i} aria-hidden="true" className={i < hud.misses ? "text-vermilion" : "text-bone-dim/55"}>✕</span>)}
              </span>}
          </div>
        }
        instructions={`按住划动切开波波。用方向键瞄准、空格出刀。${mode === "ninja-zen" ? "" : "避开带引线的炸弹。"}`}
        onRepick={repick}
        renderResult={(round, replay) => stats.current && (
          <NinjaResult mode={mode} chosen={chosen} stats={stats.current} round={round} named={named}
            replay={replay} repick={repick} onScored={onScored} onAchievements={onAchievements} />
        )}
      />
    </div>
  );
}

export default function NinjaPlayground({ shareCode, tags, initialBoards, named, daily }: {
  shareCode: string | null;
  tags: { slug: string; name: string }[];
  initialBoards: Partial<Record<NinjaMode, Leaderboard>>;
  named: boolean;
  daily?: DailyGame;
}) {
  const [mode, setMode] = useState<SelectableMode>("ninja-classic");
  const [chosen, setChosen] = useState<ChosenSet | null>(null);
  const [boards, setBoards] = useState<Partial<Record<NinjaMode, Leaderboard>>>({});
  const [playingDaily, setPlayingDaily] = useState(false);
  const [unlocked, setUnlocked] = useState<string[]>([]);
  useEffect(() => { setUnlocked(readAchievements()); }, []);
  const roundMode = playingDaily ? "ninja-daily" : mode;
  const dailyChosen = daily?.chosen?.set.slots.length === MODES.dailySlots && daily.chosen.set.slots.every(Boolean) ? daily.chosen : null;
  const period = playingDaily ? daily?.period : undefined;
  const board = boards[roundMode] ?? (playingDaily ? daily?.board : initialBoards[roundMode]) ?? EMPTY_BOARD;

  return (
    <>
      <div hidden={chosen !== null} className="space-y-5">
        <fieldset className="space-y-2">
          <legend className="mb-2 font-serif text-xl">选择模式</legend>
          <div className="flex flex-wrap gap-2">
            {NINJA_MODES.map((id) => (
              <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)}
                className={`${playButton} ${mode === id ? "border-vermilion" : ""}`}>{MODE_LABELS[id]}</button>
            ))}
            {dailyChosen && <button type="button" className={playButton} onClick={() => {
              setPlayingDaily(true); setChosen(dailyChosen);
            }}>{MODE_LABELS["ninja-daily"]}</button>}
          </div>
          <p className="text-sm text-bone-dim">{MODE_DESCRIPTION[mode]}</p>
        </fieldset>
        <BoboPicker game="ninja" config={PICKERS.ninja} tags={tags} shareCode={shareCode} onChoose={setChosen} />
        <NinjaAchievements unlocked={unlocked} />
      </div>
      {chosen && <NinjaRound chosen={chosen} mode={roundMode} board={board} named={named} period={period}
        repick={() => { setChosen(null); setPlayingDaily(false); }}
        onAchievements={setUnlocked}
        onScored={(next) => setBoards((prev) => ({ ...prev, [roundMode]: next }))} />}
      {roundMode !== "ninja-zen" && <ScoreBoard title={`波波忍者 · ${MODE_LABELS[roundMode]}排行榜`} board={board} />}
      {!chosen && mode !== "ninja-zen" && initialBoards["ninja-timed"] && <ScoreBoard
        title={`波波忍者 · ${MODE_LABELS["ninja-timed"]}排行榜`} board={initialBoards["ninja-timed"]} />}
    </>
  );
}
