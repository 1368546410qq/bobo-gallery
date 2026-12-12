"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PICKERS } from "@/lib/play/catalog";
import type { Leaderboard } from "@/lib/play/scores";
import { BoboPicker, type ChosenSet } from "../BoboPicker";
import { GameShell } from "../GameShell";
import { PlayResult } from "../PlayResult";
import { playButton, playMeta, ScoreBoard } from "../PlayUI";
import { COURSE_NAME, STAGE_IDS, STAGES, stageFor, type Course } from "./course";
import type { RunnerForm } from "./draw";
import { INITIAL_HUD, makeRunnerProgram } from "./program";
import { RUNNER_HEIGHT, RUNNER_WIDTH, type RunnerSummary } from "./simulation";

const PROGRESS_KEY = "bobo:play:runner:progress";
const PORTRAIT = { width: 640, height: RUNNER_HEIGHT };
const LANDSCAPE = { width: RUNNER_WIDTH, height: RUNNER_HEIGHT };
const COURSE_IDS = [...STAGE_IDS, "endless"] as const;
type Progress = { stages: number[]; best: (number | null)[] };

const nameOf = (course: Course) => course === "endless" ? COURSE_NAME : STAGES[course].name;

function readProgress(): Progress {
  try {
    const stored = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? "{}") ?? {};
    return {
      stages: STAGE_IDS.map((i) => [1, 2, 3].includes(stored.stages?.[i]) ? stored.stages[i] : 0),
      best: COURSE_IDS.map((_, i) => {
        const score = stored.best?.[i];
        return Number.isSafeInteger(score) && score >= 0 ? score : null;
      }),
    };
  } catch {
    return { stages: [0, 0, 0], best: [null, null, null, null] };
  }
}

function RunnerRound({ course, form, chosen, best, named, repick, onScored, onFinish, onAdvance }: {
  course: Course;
  form: RunnerForm;
  chosen: ChosenSet;
  best: number | null;
  named: boolean;
  repick: () => void;
  onScored: (board: Leaderboard) => void;
  onFinish: (summary: RunnerSummary) => void;
  onAdvance: () => void;
}) {
  const [portrait, setPortrait] = useState(false);
  const [hud, setHud] = useState(INITIAL_HUD);
  const [result, setResult] = useState<{ summary: RunnerSummary; record: boolean } | null>(null);
  const roundRef = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onFinish, best });
  useEffect(() => { callbacks.current = { onFinish, best }; }, [onFinish, best]);
  const program = useMemo(() => makeRunnerProgram(course, form, setHud, (summary) => {
    const previousBest = callbacks.current.best;
    setResult({ summary, record: previousBest === null || summary.score > previousBest });
    callbacks.current.onFinish(summary);
  }), [course, form]);

  useEffect(() => {
    const query = matchMedia("(max-width: 639px) and (orientation: portrait)");
    const sync = () => setPortrait(query.matches);
    sync();
    roundRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  return (
    <div ref={roundRef} className="scroll-mt-12 space-y-2">
      {portrait && <p className="text-xs text-bone-dim">横屏可以看见更远的障碍。</p>}
      <GameShell chosen={chosen} program={program} best={best} field={portrait ? PORTRAIT : LANDSCAPE}
        instructions="左半屏轻点跳跃，右半屏轻点滑铲，也可上下滑。键盘用空格或 ↑ 跳、↓ 滑铲。"
        onRepick={repick}
        hud={
          <div className={`flex min-h-5 flex-wrap gap-x-4 gap-y-1 tabular-nums ${playMeta}`}>
            <span>{nameOf(course)}</span>
            <span>距离 {hud.distance}{course !== "endless" ? ` / ${stageFor(course).goal / 10}` : ""} 米</span>
            <span>金币 {hud.coins}</span>
            {hud.magnet > 0 && <span>磁铁 {Math.ceil(hud.magnet)} 秒</span>}
            {hud.shield && <span>护盾</span>}
            {hud.boost > 0 && <span>冲刺 {Math.ceil(hud.boost)} 秒</span>}
          </div>
        }
        renderResult={(round, replay) => result && (
          <PlayResult chosen={chosen} round={round} named={named} replay={replay} repick={repick} onScored={onScored}
            mode={course === "endless" ? "runner-endless" : undefined}
            details={
              <div className="space-y-3">
                <p className={playMeta}>
                  {result.summary.cleared ? "通关" : "本次奔跑结束"} · {result.summary.distance} 米 · 金币 {result.summary.coins}
                  {course !== "endless" && ` / ${result.summary.totalCoins}`}
                  {result.record ? " · 新纪录" : " · 未超过纪录"}
                </p>
                {result.summary.cleared && (
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-vermilion" aria-label={`获得 ${result.summary.stars} 星`}>
                      {"★".repeat(result.summary.stars)}{"☆".repeat(3 - result.summary.stars)}
                    </span>
                    <button type="button" className={playButton} onClick={onAdvance}>
                      {course === 2 ? "前往无尽模式" : "进入下一关"}
                    </button>
                  </div>
                )}
              </div>
            } />
        )}
      />
    </div>
  );
}

export default function RunnerPlayground({ shareCode, tags, initialBoard, named }: {
  shareCode: string | null;
  tags: { slug: string; name: string }[];
  initialBoard: Leaderboard;
  named: boolean;
}) {
  const [course, setCourse] = useState<Course>(0);
  const [form, setForm] = useState<RunnerForm>("run");
  const [chosen, setChosen] = useState<ChosenSet | null>(null);
  const [board, setBoard] = useState(initialBoard);
  const [progress, setProgress] = useState(readProgress);
  const index = COURSE_IDS.indexOf(course);
  const localBest = progress.best[index];
  const best = course === "endless" && board.mine ? Math.max(localBest ?? 0, board.mine.score) : localBest;

  function save(summary: RunnerSummary) {
    const stored = readProgress();
    const next = {
      stages: STAGE_IDS.map((i) => Math.max(stored.stages[i], progress.stages[i], course === i ? summary.stars : 0)),
      best: COURSE_IDS.map((_, i) => {
        const scores = [stored.best[i], progress.best[i], i === index ? summary.score : null];
        return scores.every((score) => score === null) ? null : Math.max(...scores.map((score) => score ?? 0));
      }),
    };
    setProgress(next);
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(next)); } catch { /* optional storage */ }
  }

  return (
    <>
      <div hidden={chosen !== null} className="space-y-5">
        <fieldset>
          <legend className="mb-2 font-serif text-xl">选择路线</legend>
          <div className="flex flex-wrap gap-2">
            {COURSE_IDS.map((id, i) => {
              const locked = progress.stages.slice(0, i).some((stars) => stars === 0);
              return <button key={id} type="button" disabled={locked} aria-pressed={course === id}
                className={`${playButton} ${course === id ? "border-vermilion" : ""}`} onClick={() => setCourse(id)}>
                {nameOf(id)}{locked ? " · 未解锁" : progress.stages[i] ? ` · ${"★".repeat(progress.stages[i])}` : ""}
              </button>;
            })}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2 font-serif text-xl">选择形态</legend>
          <div className="flex gap-2">
            <button type="button" aria-pressed={form === "run"} className={`${playButton} ${form === "run" ? "border-vermilion" : ""}`}
              onClick={() => setForm("run")}>奔跑</button>
            <button type="button" aria-pressed={form === "roll"} className={`${playButton} ${form === "roll" ? "border-vermilion" : ""}`}
              onClick={() => setForm("roll")}>滚球</button>
          </div>
        </fieldset>
        <BoboPicker game="runner" config={PICKERS.runner} tags={tags} shareCode={shareCode} onChoose={setChosen} />
      </div>
      {chosen && <RunnerRound key={course} chosen={chosen} course={course} form={form} best={best} named={named}
        repick={() => setChosen(null)} onScored={setBoard} onFinish={save}
        onAdvance={() => setCourse(COURSE_IDS[Math.min(index + 1, COURSE_IDS.length - 1)])} />}
      <ScoreBoard title="波波酷跑 · 无尽排行榜" board={board} />
    </>
  );
}
