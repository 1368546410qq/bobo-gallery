"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { playDate } from "@/lib/play/random";
import type { Leaderboard } from "@/lib/play/scores";
import type { ChosenSet } from "../BoboPicker";
import { GameLobby } from "../GameLobby";
import { GameShell } from "../GameShell";
import { PlayResult } from "../PlayResult";
import { playButton, playMeta, ScoreBoard } from "../PlayUI";
import { COURSE_NAME, STAGE_IDS, STAGES, stageFor, type Course } from "./course";
import type { RunnerForm } from "./draw";
import { INITIAL_HUD, makeRunnerProgram, type RunnerContinuation } from "./program";
import { RUNNER_HEIGHT, RUNNER_WIDTH, type RunnerSummary } from "./simulation";
import { dailyChallenge, type DailyGame } from "../daily";
import { recordRunnerTasks, runnerDailyTasks, type DailyProgress } from "./dailyTasks";
import { REWARDS, ROUTE } from "./tuning";
import type { PlaySettings } from "../settings";

const PROGRESS_KEY = "bobo:play:runner:progress";
const PORTRAIT = { width: 640, height: RUNNER_HEIGHT };
const LANDSCAPE = { width: RUNNER_WIDTH, height: RUNNER_HEIGHT };
const COURSE_IDS = [...STAGE_IDS, "endless"] as const;
type Progress = {
  stages: number[]; best: (number | null)[]; times: (number | null)[];
  meters: number; longest: number; coins: number; combo: number; bobo: number;
  coinRecord: { coins: number; distance: number };
  daily?: DailyProgress;
};
const storedNumber = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;

const nameOf = (course: Course) => course === "endless" ? COURSE_NAME : STAGES[course].name;

function readProgress(): Progress {
  try {
    const stored = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? "{}") ?? {};
    return {
      stages: STAGE_IDS.map((i) => [1, 2, 3].includes(stored.stages?.[i]) ? stored.stages[i] : 0),
      best: COURSE_IDS.map((_, i) => storedNumber(stored.best?.[i])),
      times: STAGE_IDS.map((i) => storedNumber(stored.times?.[i])),
      meters: storedNumber(stored.meters) ?? 0,
      longest: storedNumber(stored.longest) ?? 0,
      coins: storedNumber(stored.coins) ?? 0,
      combo: storedNumber(stored.combo) ?? 0,
      bobo: storedNumber(stored.bobo) ?? 0,
      coinRecord: { coins: storedNumber(stored.coinRecord?.coins) ?? 0, distance: storedNumber(stored.coinRecord?.distance) ?? 0 },
      daily: typeof stored.daily?.period === "string" ? {
        period: stored.daily.period,
        distance: storedNumber(stored.daily.distance) ?? 0,
        coins: storedNumber(stored.daily.coins) ?? 0,
        boosts: storedNumber(stored.daily.boosts) ?? 0,
      } : undefined,
    };
  } catch {
    return { stages: [0, 0, 0], best: [null, null, null, null], times: [null, null, null],
      meters: 0, longest: 0, coins: 0, combo: 0, bobo: 0, coinRecord: { coins: 0, distance: 0 } };
  }
}

function RunnerRound({ course, form, chosen, best, bestTime, named, repick, onScored, onFinish, onAdvance, period, taskPeriod, trails, coinRecord, longest }: {
  course: Course;
  form: RunnerForm;
  chosen: ChosenSet;
  best: number | null;
  bestTime: number | null;
  named: boolean;
  period?: string;
  taskPeriod?: string;
  trails: readonly PlaySettings["trail"][];
  coinRecord: Progress["coinRecord"];
  longest: number;
  repick: () => void;
  onScored: (board: Leaderboard) => void;
  onFinish: (summary: RunnerSummary) => void;
  onAdvance: () => void;
}) {
  const [portrait, setPortrait] = useState(false);
  const [hud, setHud] = useState(INITIAL_HUD);
  const [result, setResult] = useState<{
    summary: RunnerSummary; continuation: RunnerContinuation; settled: boolean; coinRecord: boolean;
  } | null>(null);
  const roundRef = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onFinish, coinRecord, longest });
  const settled = useRef(false);
  useEffect(() => { callbacks.current = { onFinish, coinRecord, longest }; }, [onFinish, coinRecord, longest]);
  const program = useMemo(() => makeRunnerProgram(course, form, setHud, (summary, continuation) => {
    settled.current = !continuation.checkpoint && !continuation.revive;
    setResult({ summary, continuation, settled: settled.current, coinRecord: summary.coins > callbacks.current.coinRecord.coins });
    if (settled.current) callbacks.current.onFinish(summary);
  }, {
    daily: !!period, get recordDistance() { return period || course !== "endless" ? undefined : callbacks.current.longest; },
  }), [course, form, period]);
  const tasks = taskPeriod ? runnerDailyTasks(taskPeriod) : [];

  function settle() {
    if (!result || settled.current) return;
    settled.current = true;
    callbacks.current.onFinish(result.summary);
    setResult({ ...result, settled: true });
  }

  function resumeRun(resume: (restore: () => void) => void, restore?: () => void) {
    if (!restore || settled.current) return;
    settled.current = true;
    setResult(null);
    resume(restore);
  }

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
        touchControls={[{ key: "ArrowUp", label: "↑ 长按跳高" }, { key: "ArrowDown", label: "↓ 按住滑铲" }]}
        challenge={period ? dailyChallenge("runner", period) : undefined}
        trails={trails}
        instructions={course === 0
          ? "跟着金币跳过障碍。轻点跳跃侧或上滑，也可按空格、↑ 或 W。能量满后双点同侧或按 Shift 冲刺。"
          : "左侧轻点跳跃，右侧轻点或按住滑铲，也可上下滑。设置可交换两侧。键盘用空格、↑ 或 W 跳，↓ 或 S 滑铲。能量满后双点同侧或按 Shift 冲刺。"}
        onRepick={repick}
        hud={
          <div className={`flex min-h-5 flex-wrap gap-x-4 gap-y-1 tabular-nums ${playMeta}`}>
            <span>{nameOf(course)}</span>
            <span>距离 {hud.distance}{course !== "endless" ? ` / ${stageFor(course).goal / ROUTE.unitPerMeter}` : ""} 米</span>
            <span>金币 {hud.balance}</span>
            <div className="grid gap-0.5">能量 {hud.energy} / {REWARDS.fullEnergy}
              <progress aria-label="冲刺能量" className="h-1 w-full accent-vermilion" max={REWARDS.fullEnergy} value={hud.energy} />
            </div>
            {hud.combo > 1 && <span>{hud.combo} 连击 · ×{hud.comboTier}</span>}
            <span aria-label={`BOBO 已收集 ${hud.letters.length} 个字母`}>
              <span className="text-vermilion">{hud.letters}</span>{"BOBO".slice(hud.letters.length)}
            </span>
            {hud.magnet > 0 && <span>磁铁 {Math.ceil(hud.magnet)} 秒</span>}
            {hud.shield && <span>护盾</span>}
            {hud.boost > 0 && <span>冲刺 {Math.ceil(hud.boost)} 秒</span>}
          </div>
        }
        renderResult={(round, replay, resume) => result && (result.settled ? (
          <PlayResult chosen={chosen} round={round} named={named} replay={replay} repick={repick} onScored={onScored}
            mode={period ? "runner-daily" : course === "endless" ? "runner-endless" : undefined}
            stats={[
              ["距离", `${result.summary.distance} 米`],
              ["收集金币", course === "endless" ? result.summary.coins : `${result.summary.coins} / ${result.summary.totalCoins}`],
              ["最高连击", result.summary.bestCombo], ["险过", result.summary.nearMisses],
              ["冲刺", result.summary.boosts], ["撞碎障碍", result.summary.broken],
              ["集齐 BOBO", result.summary.bobo], ["复活", result.summary.revived ? "1 次" : "0 次"],
            ]}
            details={
              <div className="space-y-3">
                {result.coinRecord && <p className={playMeta}>单局金币新纪录 · {result.summary.coins}</p>}
                {tasks.length > 0 && <ul className={playMeta}>
                  {tasks.map(({ key, label, goal }) => <li key={key}>
                    {label} {Math.min(result.summary[key], goal)} / {goal}{result.summary[key] >= goal && " · 完成"}
                  </li>)}
                </ul>}
                {result.summary.cleared && <p className={playMeta}>
                  通关 {(result.summary.timeMs / 1000).toFixed(2)} 秒
                  {bestTime !== null && ` · 最快 ${(bestTime / 1000).toFixed(2)} 秒`}
                </p>}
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
        ) : (
          <section aria-label="继续或结算" className="space-y-2 border-t border-hair pt-3">
            <p className={playMeta}>本次跑了 {result.summary.distance} 米，得分 {round.score}</p>
            <div className="flex flex-wrap gap-2">
              {result.continuation.checkpoint && <button type="button" className={playButton}
                onClick={() => resumeRun(resume, result.continuation.checkpoint)}>从检查点继续 · 少一颗星</button>}
              {result.continuation.revive && <button type="button" className={playButton}
                onClick={() => resumeRun(resume, result.continuation.revive)}>花 {REWARDS.reviveCoins} 金币复活</button>}
              <button type="button" className={playButton} onClick={settle}>结束并结算</button>
            </div>
          </section>
        ))}
      />
    </div>
  );
}

export default function RunnerPlayground({ shareCode, tags, initialBoard, named, daily }: {
  shareCode: string | null;
  tags: { slug: string; name: string }[];
  initialBoard: Leaderboard;
  named: boolean;
  daily?: DailyGame;
}) {
  const [course, setCourse] = useState<Course>(0);
  const [form, setForm] = useState<RunnerForm>("run");
  const [chosen, setChosen] = useState<ChosenSet | null>(null);
  const [board, setBoard] = useState(initialBoard);
  const [playingDaily, setPlayingDaily] = useState(false);
  const period = playingDaily ? daily?.period : undefined;
  const [dailyBoard, setDailyBoard] = useState(daily?.board);
  const [progress, setProgress] = useState(readProgress);
  const index = COURSE_IDS.indexOf(course);
  const localBest = progress.best[index];
  const best = course === "endless" && board.mine ? Math.max(localBest ?? 0, board.mine.score) : localBest;
  const trails = ["", ...REWARDS.trails.filter(([, meters]) => progress.meters >= meters).map(([trail]) => trail)] as const;

  function save(summary: RunnerSummary) {
    const stored = readProgress();
    const taskPeriod = playDate();
    const previousDaily = stored.daily?.period === taskPeriod ? stored.daily : progress.daily;
    const priorRecord = stored.coinRecord.coins >= progress.coinRecord.coins ? stored.coinRecord : progress.coinRecord;
    const coinRecord = summary.coins > priorRecord.coins ? { coins: summary.coins, distance: summary.distance } : priorRecord;
    const next: Progress = {
      stages: STAGE_IDS.map((i) => Math.max(stored.stages[i], progress.stages[i], !period && course === i ? summary.stars : 0)),
      best: COURSE_IDS.map((_, i) => {
        const scores = [stored.best[i], progress.best[i], !period && i === index ? summary.score : null];
        return scores.every((score) => score === null) ? null : Math.max(...scores.map((score) => score ?? 0));
      }),
      meters: Math.max(stored.meters, progress.meters) + summary.distance,
      longest: Math.max(stored.longest, progress.longest, summary.distance),
      coins: Math.max(stored.coins, progress.coins) + summary.coins,
      combo: Math.max(stored.combo, progress.combo, summary.bestCombo),
      bobo: Math.max(stored.bobo, progress.bobo) + summary.bobo,
      coinRecord,
      daily: recordRunnerTasks(taskPeriod, summary, previousDaily),
      times: STAGE_IDS.map((i) => {
        const candidates = [stored.times[i], progress.times[i], !period && course === i && summary.cleared ? summary.timeMs : null]
          .filter((value) => value !== null);
        return candidates.length ? Math.min(...candidates) : null;
      }),
    };
    setProgress(next);
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(next)); } catch { /* optional storage */ }
  }

  return (
    <>
      <div hidden={chosen !== null} className="space-y-5">
        <GameLobby game="runner" shareCode={shareCode} tags={tags} onChoose={setChosen}
          active={playingDaily ? "今日挑战" : nameOf(course)} fixed={playingDaily ? daily?.chosen : null}
          trails={trails} tip="上滑跳跃，空中可再跳一次。下滑滑铲，能量满后双击冲刺。"
          modes={[
            ...COURSE_IDS.map((id, i) => ({
              label: nameOf(id), select: () => { setPlayingDaily(false); setCourse(id); },
              unavailable: progress.stages.slice(0, i).some((stars) => stars === 0) ? "通过上一关解锁" : undefined,
              description: id === "endless" ? "速度逐渐提高，跑得越远得分越高。可用金币复活一次，成绩计入无尽榜。" :
                `目标 ${STAGES[id].goal / ROUTE.unitPerMeter} 米。${["跟着金币跳过展台，通关解锁库房。", "滑过横梁，跳过坑洞，通关解锁屋顶夜跑。", "借助弹跳垫和移动平台，通关解锁无尽模式。"][id]}`,
            })),
            { label: "今日挑战", select: () => setPlayingDaily(true), unavailable: daily?.chosen ? undefined : "暂缺",
              description: "使用指定主角跑同一条无尽赛道，不能复活。成绩计入今日榜。" },
          ]}>
          {!playingDaily && <div role="group" aria-label="角色形态" className="flex items-center gap-2">
            <span className="mr-1 text-sm text-bone-dim">角色形态</span>
            {(["run", "roll"] as const).map((value) => <button key={value} type="button" aria-pressed={form === value}
              className={playButton + " aria-pressed:border-vermilion"} onClick={() => setForm(value)}>
              {value === "run" ? "奔跑" : "滚球"}
            </button>)}
          </div>}
        </GameLobby>
        <details className="space-y-3 border-t border-hair py-3 text-sm">
          <summary>个人纪录与今日任务</summary>
          <ul className={playMeta}>
            {STAGE_IDS.map((id) => <li key={id}>{nameOf(id)} · {progress.stages[id] ? "★".repeat(progress.stages[id]) : "未通关"}
              {progress.times[id] !== null && ` · 最快 ${(progress.times[id] / 1000).toFixed(2)} 秒`}</li>)}
          </ul>
          <p className={playMeta}>
            累计 {(progress.meters / 1000).toFixed(2)} 公里 · 最远 {progress.longest} 米 · 金币 {progress.coins}
            {" · "}单局最多 {progress.coinRecord.coins} 金币 · 最高 {progress.combo} 连击 · BOBO {progress.bobo} 次 · 尾迹 {trails.length - 1} / {REWARDS.trails.length}
          </p>
          {daily && <div className="space-y-2">
            <ul className={playMeta} aria-label="今日任务">
              {runnerDailyTasks(daily.period).map(({ key, label, goal }) => {
                const value = progress.daily?.period === daily.period ? progress.daily[key] : 0;
                return <li key={key}>{label} {Math.min(value, goal)} / {goal}{value >= goal && " · ✓ 完成"}</li>;
              })}
            </ul>
            {progress.daily?.period === daily.period && runnerDailyTasks(daily.period).every(({ key, goal }) =>
              (progress.daily?.[key] ?? 0) >= goal) &&
              <span className="inline-block border border-vermilion px-2 py-0.5 text-sm text-vermilion">今日全勤</span>}
          </div>}
        </details>
      </div>
      {chosen && <RunnerRound key={`${course}:${period ?? "local"}`} chosen={chosen} course={period ? "endless" : course} form={period ? "run" : form}
        best={period ? dailyBoard?.mine?.score ?? null : best} trails={trails} coinRecord={progress.coinRecord} taskPeriod={daily?.period}
        longest={progress.longest}
        bestTime={period || course === "endless" ? null : progress.times[course]} named={named} period={period}
        repick={() => { setChosen(null); setPlayingDaily(false); }} onScored={period ? setDailyBoard : setBoard} onFinish={save}
        onAdvance={() => setCourse(COURSE_IDS[Math.min(index + 1, COURSE_IDS.length - 1)])} />}
      <ScoreBoard title={period ? "波波酷跑 · 今日挑战" : "波波酷跑 · 无尽排行榜"} board={period && dailyBoard ? dailyBoard : board} />
    </>
  );
}
