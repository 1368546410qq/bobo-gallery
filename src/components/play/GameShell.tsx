"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { ChosenSet } from "./BoboPicker";
import { loadAssets, releaseAssets, type GameAsset } from "./assets";
import { createSound, makeNoteSequence, type GameProgram, type GameRun, STEP_SECONDS } from "./runtime";
import { createJuice } from "./juice";
import { readPlaySettings, savePlaySettings, type PlaySettings } from "./settings";
import { GameSettings, GUIDES } from "./GameSettings";
import { selections } from "@/lib/play/share";
import { playButton, playMeta } from "./PlayUI";

export type RoundResult = { score: number; durationMs: number; assisted?: boolean; period?: string; newRecord?: boolean };
type Phase = "start" | "playing" | "paused" | "countdown" | "result";
const MUTE_KEY = "bobo:play:muted";
const SHELL = { resumeSteps: 3, resumeStepMs: 600, maxDpr: 3, maxFrameSteps: 5 } as const;

export function GameShell({ chosen, program, best, finishLabel, hud, instructions, field, overlay, onRepick, renderResult, challenge, trails, touchControls = [] }: {
  chosen: ChosenSet; program: GameProgram; best: number | null; finishLabel?: string;
  hud?: ReactNode; instructions?: string;
  field?: { width: number; height: number }; overlay?: ReactNode;
  onRepick: () => void;
  challenge?: { period: string; random: () => () => number };
  trails?: readonly PlaySettings["trail"][];
  touchControls?: readonly { key: string; label: string }[];
  renderResult: (round: RoundResult, replay: () => void, resume: (restore: () => void) => void) => React.ReactNode;
}) {
  const [phase, setPhase] = useState<Phase>("start");
  const [bitmaps, setBitmaps] = useState<GameAsset[] | null>(null);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);
  const [score, setScore] = useState(0);
  const [round, setRound] = useState<RoundResult | null>(null);
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [message, setMessage] = useState("");
  const [settings, setSettings] = useState(readPlaySettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [guide, setGuide] = useState(-1);
  const [countdown, setCountdown] = useState<number>(SHELL.resumeSteps);
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const run = useRef<GameRun | null>(null);
  const phaseRef = useRef<Phase>("start");
  const points = useRef(0);
  const ticks = useRef(0);
  const audio = useRef<AudioContext | null>(null);
  const mute = useRef(false);
  const settingsRef = useRef(settings);
  const roundAssist = useRef(false);
  const roundPeriod = useRef<string | undefined>(undefined);
  const effects = useRef<ReturnType<typeof createJuice> | null>(null);
  const [playSound] = useState(createSound);
  const activePointers = useRef(new Set<number>());
  const initialBest = useRef(best);
  const guideSteps = GUIDES[chosen.set.game];
  const total = selections(chosen.set).length;
  const { assetPixels, maxDurationMs } = program;
  const { width, height } = field ?? program;

  useEffect(() => {
    try { mute.current = localStorage.getItem(MUTE_KEY) === "1"; } catch { /* optional storage */ }
    setMuted(mute.current);
    return () => {
      run.current?.dispose?.();
      run.current = null;
      void audio.current?.close().catch(() => {});
      audio.current = null;
    };
  }, []);

  function closeGuide() {
    setGuide(-1);
  }

  function changeSettings(next: PlaySettings) {
    settingsRef.current = next;
    if (phaseRef.current === "paused" && next.assist) roundAssist.current = true;
    setSettings(next);
    savePlaySettings(next);
  }

  useEffect(() => {
    const controller = new AbortController();
    let loaded: GameAsset[] = [];
    void loadAssets(selections(chosen.set), chosen.items, {
      circular: chosen.circular, pixels: assetPixels, signal: controller.signal, onProgress: setProgress,
    }).then((result) => {
      if (controller.signal.aborted) releaseAssets(result);
      else { loaded = result; setBitmaps(result); }
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => { controller.abort(); releaseAssets(loaded); };
  }, [assetPixels, chosen]);

  function update(next: Phase) {
    phaseRef.current = next;
    setPhase(next);
  }

  function unlockAudio() {
    if (mute.current) return;
    try {
      audio.current ??= new AudioContext();
      void audio.current.resume().catch(() => {});
    } catch { /* play without sound */ }
  }

  function end() {
    if (phaseRef.current !== "playing" && phaseRef.current !== "paused") return;
    setRound({ score: points.current, durationMs: Math.max(1, Math.round(ticks.current * STEP_SECONDS * 1000)),
      assisted: roundAssist.current, period: roundPeriod.current, newRecord: initialBest.current === null || points.current > initialBest.current });
    update("result");
  }

  function begin() {
    if (!bitmaps) return;
    unlockAudio();
    run.current?.dispose?.();
    ticks.current = points.current = 0;
    initialBest.current = best;
    roundAssist.current = settingsRef.current.assist;
    roundPeriod.current = challenge?.period;
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const note = makeNoteSequence();
    effects.current = createJuice({ motion: !reducedMotion, shakeEnabled: () => settingsRef.current.shake,
      vibration: () => settingsRef.current.vibration });
    setScore(0);
    setRound(null);
    run.current = program.create(bitmaps, {
      setScore: (next) => { points.current = next; setScore(next); },
      finish: end,
      sound: (pitch) => { if (!mute.current) playSound(audio.current, settingsRef.current.volume, pitch); },
      note: () => note(ticks.current * STEP_SECONDS),
      juice: effects.current.api,
      get settings() { return settingsRef.current; },
      reducedMotion,
    }, chosen.set, challenge?.random() ?? Math.random);
    run.current.resize?.(width, height);
    update("playing");
    canvas.current?.focus({ preventScroll: true });
  }

  // The lobby already received the start gesture. Don't ask for it again after loading.
  useEffect(() => {
    if (!bitmaps || phaseRef.current !== "start") return;
    begin();
    if (document.hidden || !document.hasFocus()) pause();
    else frame.current?.scrollIntoView({ block: "start", behavior: "instant" });
    // The initial asset load owns this transition. Replays call begin directly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bitmaps]);

  function pause() {
    if (phaseRef.current !== "playing" && phaseRef.current !== "countdown") return;
    activePointers.current.clear();
    run.current?.paused?.();
    update("paused");
  }

  function continueRound() {
    unlockAudio();
    setCountdown(SHELL.resumeSteps);
    update("countdown");
  }

  useEffect(() => {
    if (phase !== "countdown") return;
    const id = window.setTimeout(() => {
      if (countdown > 1) setCountdown(countdown - 1);
      else {
        update("playing");
        canvas.current?.focus({ preventScroll: true });
      }
    }, SHELL.resumeStepMs);
    return () => window.clearTimeout(id);
  }, [phase, countdown]);

  useEffect(() => {
    run.current?.resize?.(width, height);
  }, [width, height]);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const draw = (alpha: number) => {
      const ctx = element.getContext("2d");
      if (!ctx || !run.current) return;
      ctx.setTransform(element.width / width, 0, 0, element.height / height, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.save();
      effects.current?.transform(ctx);
      run.current.draw(ctx, alpha);
      ctx.restore();
      effects.current?.draw(ctx, width, height);
    };
    const resize = () => {
      const box = element.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, SHELL.maxDpr);
      const w = Math.max(1, Math.round(box.width * dpr));
      const h = Math.max(1, Math.round(box.height * dpr));
      if (element.width !== w) element.width = w;
      if (element.height !== h) element.height = h;
      draw(0);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    window.addEventListener("resize", resize);
    resize();

    let id = 0, previous: number | null = null, accumulator = 0;
    const tick = (now: number) => {
      if (phaseRef.current !== "playing") return;
      if (previous !== null) {
        const dt = Math.min((now - previous) / 1000, STEP_SECONDS * SHELL.maxFrameSteps);
        accumulator += effects.current?.advance(dt) ?? dt;
      }
      previous = now;
      while (accumulator >= STEP_SECONDS && phaseRef.current === "playing") {
        accumulator -= STEP_SECONDS;
        ticks.current++;
        run.current?.step(STEP_SECONDS);
        if (maxDurationMs && Math.round(ticks.current * STEP_SECONDS * 1000) >= maxDurationMs) end();
        if (effects.current?.stopped) { accumulator = 0; break; }
      }
      draw(accumulator / STEP_SECONDS);
      if (phaseRef.current === "playing") id = requestAnimationFrame(tick);
    };
    if (phase === "playing") id = requestAnimationFrame(tick);
    return () => { observer.disconnect(); window.removeEventListener("resize", resize); cancelAnimationFrame(id); };
    // Resizing and each playing phase own one render loop; game/score state is held in refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, width, height, maxDurationMs]);

  useEffect(() => {
    const visibility = () => { if (document.hidden) pause(); };
    const syncFullscreen = () => setFullscreen(document.fullscreenElement === frame.current);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("blur", pause);
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("blur", pause);
      document.removeEventListener("fullscreenchange", syncFullscreen);
    };
  }, []);

  function pointer(event: PointerEvent<HTMLCanvasElement>, type: "down" | "move" | "up" | "cancel") {
    if (phaseRef.current !== "playing") return;
    if (type === "down") {
      activePointers.current.add(event.pointerId);
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    const box = event.currentTarget.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const releasedOutside = type === "up" && (event.clientX < box.left || event.clientX > box.right ||
      event.clientY < box.top || event.clientY > box.bottom);
    if (type === "cancel" || type === "up") {
      if (!activePointers.current.delete(event.pointerId)) return;
    }
    const samples = type === "move" ? event.nativeEvent.getCoalescedEvents?.() : undefined;
    function dispatch(sample: { clientX: number; clientY: number; timeStamp: number }) {
      if (phaseRef.current !== "playing") return;
      run.current?.pointer?.({
        type: releasedOutside ? "cancel" : type,
        x: (sample.clientX - box.left) * width / box.width, y: (sample.clientY - box.top) * height / box.height,
        id: event.pointerId, pointerType: event.pointerType, timeMs: sample.timeStamp,
      });
    }
    if (samples?.length) {
      for (const sample of samples) dispatch(sample);
      const last = samples[samples.length - 1];
      if (last.clientX !== event.clientX || last.clientY !== event.clientY) dispatch(event);
    } else dispatch(event);
    if (type === "cancel" || releasedOutside) pause();
  }

  return (
    <div ref={frame}
      onPointerDownCapture={() => { if (audio.current?.state === "suspended") unlockAudio(); }}
      onKeyDownCapture={() => { if (audio.current?.state === "suspended") unlockAudio(); }}
      className="play-console scroll-mt-12 space-y-3 border border-hair bg-ink p-3 fullscreen:overflow-auto sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="play-score mr-auto"><span className={playMeta}>分数</span> <strong>{score}</strong> <span className={playMeta}>最高 {best ?? "—"}</span></p>
        <button type="button" className={playButton} aria-pressed={muted} onClick={() => {
          mute.current = !mute.current;
          setMuted(mute.current);
          if (mute.current) void audio.current?.suspend().catch(() => {});
          else unlockAudio();
          try { localStorage.setItem(MUTE_KEY, mute.current ? "1" : "0"); } catch { /* optional storage */ }
        }}>{muted ? "开启音效" : "静音"}</button>
        <button type="button" className={playButton} aria-pressed={fullscreen} onClick={async () => {
          try {
            if (document.fullscreenElement === frame.current) await document.exitFullscreen();
            else await frame.current?.requestFullscreen();
            setMessage("");
          } catch { setMessage("当前浏览器无法进入全屏。"); }
        }}>{fullscreen ? "退出全屏" : "全屏"}</button>
        {phase === "playing" && <button type="button" className={playButton} onClick={pause}>暂停</button>}
        {phase === "playing" && finishLabel && <button type="button" className={playButton} onClick={end}>{finishLabel}</button>}
      </div>
      {message && <p role="status" className="text-xs text-bone-dim">{message}</p>}
      {phase !== "result" && hud}
      <div className="relative mx-auto max-w-full" style={{ width: `min(${width}px, ${64 * width / height}dvh)` }}>
        <canvas ref={canvas} aria-label="游戏画布" tabIndex={phase === "playing" ? 0 : -1}
          className="block w-full touch-none border border-hair bg-ink-2 outline-offset-4"
          style={{ aspectRatio: `${width} / ${height}`, touchAction: "none" }}
          onPointerDown={(event) => pointer(event, "down")}
          onPointerMove={(event) => pointer(event, "move")}
          onPointerUp={(event) => pointer(event, "up")}
          onPointerCancel={(event) => pointer(event, "cancel")}
          onLostPointerCapture={(event) => pointer(event, "cancel")}
          onBlur={(event) => {
            if (phaseRef.current === "playing" && event.relatedTarget && !frame.current?.contains(event.relatedTarget)) pause();
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") { event.preventDefault(); pause(); }
            else if (phaseRef.current === "playing" && run.current?.key?.(event.key, true)) event.preventDefault();
          }}
          onKeyUp={(event) => {
            if (phaseRef.current === "playing" && run.current?.key?.(event.key, false)) event.preventDefault();
          }}
        />
        {overlay}
        {(phase === "start" || phase === "paused" || phase === "countdown") && (
          <div className="absolute inset-0 grid place-content-center gap-2 overflow-auto bg-ink/85 p-2 text-center">
            {guide >= 0 ? <>
              <span className="play-guide-gesture font-serif text-4xl text-vermilion" aria-hidden="true">{guideSteps[guide][0]}</span>
              <p className="max-w-56 text-sm">{guideSteps[guide][1]}</p>
              <div className="flex justify-center gap-2">
                <button type="button" className={playButton} onClick={closeGuide}>跳过</button>
                <button type="button" className={playButton} onClick={() => guide + 1 === guideSteps.length ? closeGuide() : setGuide(guide + 1)}>
                  {guide + 1 === guideSteps.length ? "完成引导" : "下一步"}
                </button>
              </div>
            </> : phase === "countdown" ? <p role="status" className="font-serif text-5xl text-vermilion">{countdown}</p> : <>
            {phase === "start" && failed && <p role="alert">素材加载失败。</p>}
            {phase === "start" && !bitmaps && !failed && <p role="status">正在准备标本… {progress} / {total}</p>}
            {phase === "paused" && instructions && <details className="max-w-[15rem] text-xs leading-relaxed text-bone-dim">
              <summary>操作说明</summary>{instructions}
            </details>}
            {phase === "paused" && <button type="button" className={playButton} onClick={continueRound}>继续</button>}
            {phase === "paused" && <button type="button" className={playButton} onClick={() => setSettingsOpen(true)}>设置</button>}
            <button type="button" className={playButton} onClick={onRepick}>换一套波波</button>
            </>}
          </div>
        )}
      </div>
      {phase === "playing" && touchControls.length > 0 && <div className="play-touch-controls" aria-label="触屏操作">
        {(settings.leftHand ? [...touchControls].reverse() : touchControls).map(({ key, label }) => <button type="button" key={key}
          onPointerDown={(event) => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); run.current?.key?.(key, true); }}
          onLostPointerCapture={() => run.current?.key?.(key, false)}
          onPointerUp={() => run.current?.key?.(key, false)}
          onKeyDown={(event) => { if (event.key === " " || event.key === "Enter") { event.preventDefault(); run.current?.key?.(key, true); } }}
          onKeyUp={(event) => { if (event.key === " " || event.key === "Enter") run.current?.key?.(key, false); }}
          onBlur={() => run.current?.key?.(key, false)}>{label}</button>)}
      </div>}
      {settingsOpen && <GameSettings game={chosen.set.game} settings={settings} onChange={changeSettings} trails={trails}
        onGuide={() => { setSettingsOpen(false); setGuide(0); }} onClose={() => setSettingsOpen(false)} />}
      {round && phase === "result" && renderResult(round, begin, (restore) => { restore(); setRound(null); continueRound(); })}
    </div>
  );
}
