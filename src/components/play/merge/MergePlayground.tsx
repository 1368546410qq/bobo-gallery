"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PICKERS } from "@/lib/play/catalog";
import { playDate } from "@/lib/play/random";
import type { Leaderboard } from "@/lib/play/scores";
import type { GameAsset } from "../assets";
import { BoboPicker, type ChosenSet } from "../BoboPicker";
import { GameShell, type RoundResult } from "../GameShell";
import { PlayResult } from "../PlayResult";
import { playButton, playMeta, ScoreBoard } from "../PlayUI";
import { dailyChallenge, type DailyGame } from "../daily";
import { makeMergeProgram, type MergeHud, type MergeStats } from "./program";
import { POWERS } from "./mechanics";
import { ACHIEVEMENTS, readProgress, recordDiscovery, recordRound, ringKey, saveProgress, type Progress } from "./progress";
import { makeShareCard } from "./shareCard";
import { MERGE, type MergeMode } from "./tuning";

const LABELS = { classic: "经典", daily: "今日挑战", zen: "禅意" } as const;

function DiscoveryRing({ items, discovered, compact = false }: { items: ChosenSet["items"]; discovered: readonly number[]; compact?: boolean }) {
  const complete = discovered.length === items.length;
  return (
    <div className={compact ? "merge-ring merge-ring-compact" : "merge-ring"}>
      <ol aria-label="进化环" className="relative size-full rounded-full border border-hair">
        {items.map((item, index) => {
          const lit = discovered.includes(index);
          const angle = index / items.length * 2 * Math.PI - Math.PI / 2;
          return (
            <li key={item.id} aria-label={lit ? `等级 ${index + 1} ${item.name}，已发现` : `等级 ${index + 1}，待发现`}
              title={lit ? item.name : `待发现 · 等级 ${index + 1}`}
              style={{ left: `${50 + 38 * Math.cos(angle)}%`, top: `${50 + 38 * Math.sin(angle)}%` }}
              className={`merge-ring-slot absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center overflow-hidden rounded-full border ${lit ? "border-vermilion text-bone" : "border-hair text-bone-dim"}`}>
              {lit && item.thumb ? <img src={item.thumb} alt="" className="size-full object-cover" /> : index + 1}
            </li>
          );
        })}
      </ol>
      <p className={`pointer-events-none absolute inset-0 grid place-items-center ${playMeta}`}>
        {complete && !compact ? <span className="border-2 border-double border-vermilion px-1.5 py-0.5 text-vermilion">全图鉴</span>
          : <span aria-label={`已发现 ${discovered.length} / ${items.length}`}>{discovered.length} / {items.length}</span>}
      </p>
    </div>
  );
}

function RoundHud({ chosen, hud, mode, discovered }: {
  chosen: ChosenSet; hud: MergeHud; mode: MergeMode; discovered: readonly number[];
}) {
  const next = chosen.items[hud.next];
  const held = hud.held === null ? null : chosen.items[hud.held];
  return (
    <div className="mx-auto w-full max-w-[400px] space-y-2">
      <div className="flex items-start justify-between gap-3">
        <DiscoveryRing items={chosen.items} discovered={discovered} compact />
        <div className="flex shrink-0 items-center gap-2 text-right">
          <p className={playMeta}>下一个<br />等级 {hud.next + 1}</p>
          <span className="grid size-9 place-items-center overflow-hidden rounded-full border border-hair text-xs">
            {next?.thumb ? <img src={next.thumb} alt={next.name} className="size-full object-cover" /> : hud.next + 1}
          </span>
        </div>
      </div>
      {hud.warning && <p role="status" className="text-xs text-vermilion">波波越过警戒线</p>}
      <div className={`flex flex-wrap items-center gap-1 ${hud.leftHand ? "flex-row-reverse" : ""}`}>
        {mode !== "daily" && (
          <button className={`${playButton} gap-1`} type="button" disabled={!hud.canHold}
            onPointerDown={(event) => event.preventDefault()} onClick={() => hud.act("hold")}>
            {held?.thumb && <img src={held.thumb} alt={held.name} className="size-5 rounded-full object-cover" />}
            暂存 {hud.held === null ? "—" : `等级 ${hud.held + 1}`} (C)
          </button>
        )}
        <span className={playMeta}>连锁 ×{hud.multiplier} · 能量 {hud.energy}/{MERGE.energyMax}</span>
      </div>
      <div className={`flex flex-wrap gap-1 ${hud.leftHand ? "flex-row-reverse" : ""}`}>
        {POWERS.filter(([power]) => mode !== "daily" || power === "shake").map(([power, label, shortcut]) => (
          <button key={power} className={`${playButton} aria-pressed:border-vermilion`} type="button"
            disabled={hud.energy < MERGE.energyMax} aria-pressed={power === "shake" ? undefined : hud.selected === power}
            onPointerDown={(event) => event.preventDefault()} onClick={() => hud.act(power)}>{label} ({shortcut})</button>
        ))}
        {mode === "zen" && <button className={playButton} type="button"
          onPointerDown={(event) => event.preventDefault()} onClick={() => hud.act("clear")}>清除上半堆 (X)</button>}
      </div>
      {hud.selected && <p role="status" className={playMeta}>点选高亮波波，或用 ← → 瞄准后按空格确认。</p>}
    </div>
  );
}

function ResultDetails({ chosen, stats, round, mode, discovered, assets, updateProgress }: {
  chosen: ChosenSet; stats: MergeStats; round: RoundResult; mode: MergeMode; discovered: readonly number[];
  assets: GameAsset[]; updateProgress: (update: (previous: Progress) => Progress) => void;
}) {
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const [date] = useState(() => round.period ?? playDate());
  const levels = chosen.items.length;

  useEffect(() => {
    updateProgress((previous) => recordRound(previous, stats, mode, levels, round.score, round.period));
  }, [levels, mode, round.period, round.score, stats, updateProgress]);

  async function exportCard() {
    setPending(true);
    setNotice("");
    try {
      const png = await makeShareCard({ assets, names: chosen.items.map((item) => item.name), discovered,
        stats, score: round.score, date, label: LABELS[mode] });
      const url = URL.createObjectURL(png);
      const link = document.createElement("a");
      link.href = url;
      link.download = `bobo-merge-${date}.png`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice("成绩图已生成。");
    } catch {
      setNotice("无法生成成绩图，请重试。");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-2">
      <DiscoveryRing items={chosen.items} discovered={discovered} />
      <button className={playButton} type="button" disabled={pending || !assets.length}
        onClick={() => void exportCard()}>{pending ? "正在生成…" : "下载成绩图"}</button>
      {notice && <p role="status" className={playMeta}>{notice}</p>}
    </div>
  );
}

export default function MergePlayground({ shareCode, tags, initialBoard, named, daily }: {
  shareCode: string | null;
  tags: { slug: string; name: string }[];
  initialBoard: Leaderboard;
  named: boolean;
  daily?: DailyGame;
}) {
  const [chosen, setChosen] = useState<ChosenSet | null>(null);
  const [hud, setHud] = useState<MergeHud | null>(null);
  const [board, setBoard] = useState<Leaderboard | null>(null);
  const [mode, setMode] = useState<MergeMode>("classic");
  const [dailyBoard, setDailyBoard] = useState(daily?.board);
  const [progress, setProgress] = useState<Progress>({ rings: {}, earned: [], dailyPeriods: [] });
  const progressRef = useRef(progress);
  const assets = useRef<GameAsset[]>([]);
  useEffect(() => {
    progressRef.current = readProgress();
    setProgress(progressRef.current);
  }, []);
  const updateProgress = useCallback((update: (previous: Progress) => Progress) => {
    progressRef.current = saveProgress(update, progressRef.current);
    setProgress(progressRef.current);
  }, []);
  const currentBoard = mode === "daily" ? dailyBoard : board ?? initialBoard;
  const key = chosen ? ringKey(chosen.items.map(({ id }) => id)) : "";
  const discovered = progress.rings[key] ?? [];
  const dailyChoice = daily?.chosen?.items.length === MERGE.dailyLevels ? daily.chosen : null;
  const program = useMemo(() => makeMergeProgram(setHud, {
    names: chosen?.items.map((item) => item.name) ?? [],
    mode,
    onDiscover: (level) => updateProgress((previous) => recordDiscovery(previous, key, level)),
    onAssets: (loaded) => { assets.current = loaded; },
  }), [chosen, key, mode, updateProgress]);

  function repick() {
    setChosen(null);
    setHud(null);
    if (mode === "daily") setMode("classic");
    assets.current = [];
  }

  return (
    <>
      <div hidden={chosen !== null}>
        <div className="mb-3 flex flex-wrap gap-2" aria-label="合成模式">
          <button className={`${playButton} aria-pressed:border-vermilion`} type="button" aria-pressed={mode === "classic"} onClick={() => setMode("classic")}>经典</button>
          <button className={`${playButton} aria-pressed:border-vermilion`} type="button" aria-pressed={mode === "zen"} onClick={() => setMode("zen")}>禅意</button>
          <button className={playButton} type="button" disabled={!dailyChoice} onClick={() => {
            if (dailyChoice) { setMode("daily"); setChosen(dailyChoice); }
          }}>今日挑战</button>
        </div>
        <BoboPicker game="merge" config={PICKERS.merge} tags={tags} shareCode={shareCode} onChoose={setChosen} />
      </div>
      {chosen && (
        <GameShell chosen={chosen} program={program} best={mode === "zen" ? null : currentBoard?.mine?.score ?? null}
          finishLabel={mode === "zen" ? "结束本局" : undefined}
          challenge={mode === "daily" && daily ? dailyChallenge("merge", daily.period) : undefined}
          hud={hud ? <RoundHud chosen={chosen} hud={hud} mode={mode} discovered={discovered} /> :
            <div className="mx-auto w-full max-w-[400px]"><DiscoveryRing items={chosen.items} discovered={discovered} compact /></div>}
          instructions={`${LABELS[mode]} · 拖动瞄准，松开投放，向上滑出可取消。键盘用 ← → 瞄准、空格投放。${mode === "daily" ? "今日使用固定的八个波波，道具仅可震荡。" : " C 暂存。"}`}
          onRepick={repick}
          renderResult={(round, replay) => (
            <PlayResult mode={mode === "zen" ? undefined : mode === "daily" ? "merge-daily" : "merge"}
              chosen={chosen} round={mode === "zen" ? { ...round, newRecord: false } : round} named={named} replay={replay}
              stats={hud ? [["最高等级", hud.highest < 0 ? "—" : hud.highest + 1], ["最长连锁", hud.maxChain],
                ["合成次数", hud.merges], ["投放次数", hud.drops], ["道具次数", hud.powers],
                mode === "zen" ? ["清除个数", hud.cleared] : ["顶级合成", hud.largest]] : undefined}
              details={hud && <ResultDetails chosen={chosen} stats={hud} round={round} mode={mode} discovered={discovered}
                assets={assets.current} updateProgress={updateProgress} />}
              repick={repick} onScored={mode === "daily" ? setDailyBoard : setBoard} />
          )}
        />
      )}
      <details className="border-t border-hair py-3 text-sm">
        <summary className="cursor-pointer">本机成就 {progress.earned.length} / {Object.keys(ACHIEVEMENTS).length}</summary>
        <ul className="mt-2 grid gap-1 sm:grid-cols-2">
          {Object.entries(ACHIEVEMENTS).map(([id, name]) => {
            const earned = progress.earned.some((item) => item === id);
            return <li key={id} className={earned ? "text-bone" : "text-bone-dim"}>{earned ? "已达成" : "待解锁"} · {name}</li>;
          })}
        </ul>
      </details>
      {mode !== "zen" && currentBoard &&
        <ScoreBoard title={mode === "daily" ? "合成大波波 · 今日挑战" : "合成大波波排行榜"} board={currentBoard} />}
    </>
  );
}
