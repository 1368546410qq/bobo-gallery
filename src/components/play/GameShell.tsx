"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { ChosenSet } from "./BoboPicker";
import { loadAssets, releaseAssets, type GameAsset } from "./assets";
import { type GameProgram, type GameRun, STEP_SECONDS, tone } from "./runtime";
import { selections } from "@/lib/play/share";
import { playButton, playMeta } from "./PlayUI";

export type RoundResult = { score: number; durationMs: number };
type Phase = "start" | "playing" | "paused" | "result";
const MUTE_KEY = "bobo:play:muted";

export function GameShell({ chosen, program, best, finishLabel, hud, instructions, field, overlay, onRepick, renderResult }: {
  chosen: ChosenSet; program: GameProgram; best: number | null; finishLabel?: string;
  hud?: ReactNode; instructions?: string;
  field?: { width: number; height: number }; overlay?: ReactNode;
  onRepick: () => void;
  renderResult: (round: RoundResult, replay: () => void) => React.ReactNode;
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
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const run = useRef<GameRun | null>(null);
  const phaseRef = useRef<Phase>("start");
  const points = useRef(0);
  const ticks = useRef(0);
  const audio = useRef<AudioContext | null>(null);
  const mute = useRef(false);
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
    setRound({ score: points.current, durationMs: Math.max(1, Math.round(ticks.current * STEP_SECONDS * 1000)) });
    update("result");
  }

  function begin() {
    if (!bitmaps) return;
    unlockAudio();
    run.current?.dispose?.();
    ticks.current = points.current = 0;
    setScore(0);
    setRound(null);
    run.current = program.create(bitmaps, {
      setScore: (next) => { points.current = next; setScore(next); },
      finish: end,
      sound: (pitch) => { if (!mute.current) tone(audio.current, pitch); },
      reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
    }, chosen.set);
    run.current.resize?.(width, height);
    update("playing");
    canvas.current?.focus({ preventScroll: true });
  }

  function pause() {
    if (phaseRef.current !== "playing") return;
    run.current?.paused?.();
    update("paused");
  }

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
      run.current.draw(ctx, alpha);
    };
    const resize = () => {
      const box = element.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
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
      if (previous !== null) accumulator += Math.min((now - previous) / 1000, STEP_SECONDS * 5);
      previous = now;
      while (accumulator >= STEP_SECONDS && phaseRef.current === "playing") {
        accumulator -= STEP_SECONDS;
        ticks.current++;
        run.current?.step(STEP_SECONDS);
        if (maxDurationMs && Math.round(ticks.current * STEP_SECONDS * 1000) >= maxDurationMs) end();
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
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("fullscreenchange", syncFullscreen);
    };
  }, []);

  function pointer(event: PointerEvent<HTMLCanvasElement>, type: "down" | "move" | "up" | "cancel") {
    if (phaseRef.current !== "playing") return;
    if (type === "down") event.currentTarget.setPointerCapture(event.pointerId);
    const box = event.currentTarget.getBoundingClientRect();
    if (!box.width || !box.height) return;
    run.current?.pointer?.({
      type, x: (event.clientX - box.left) * width / box.width, y: (event.clientY - box.top) * height / box.height,
      id: event.pointerId, pointerType: event.pointerType, timeMs: event.timeStamp,
    });
  }

  return (
    <div ref={frame} className="space-y-3 border border-hair bg-ink p-3 fullscreen:overflow-auto sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className={`mr-auto ${playMeta}`}>分数 {score} · 最高 {best ?? "—"}</p>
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
      <div className="relative mx-auto max-w-full" style={{ width: `min(${width}px, ${68 * width / height}dvh)` }}>
        <canvas ref={canvas} aria-label="游戏画布" tabIndex={phase === "playing" ? 0 : -1}
          className="block w-full touch-none border border-hair bg-ink-2 outline-offset-4"
          style={{ aspectRatio: `${width} / ${height}`, touchAction: "none" }}
          onPointerDown={(event) => pointer(event, "down")}
          onPointerMove={(event) => pointer(event, "move")}
          onPointerUp={(event) => pointer(event, "up")}
          onPointerCancel={(event) => pointer(event, "cancel")}
          onLostPointerCapture={(event) => pointer(event, "cancel")}
          onBlur={() => run.current?.paused?.()}
          onKeyDown={(event) => {
            if (event.key === "Escape") { event.preventDefault(); pause(); }
            else if (phaseRef.current === "playing" && run.current?.key?.(event.key, true)) event.preventDefault();
          }}
          onKeyUp={(event) => { if (run.current?.key?.(event.key, false)) event.preventDefault(); }}
        />
        {overlay}
        {(phase === "start" || phase === "paused") && (
          <div className="absolute inset-0 grid place-content-center gap-2 bg-ink/85 p-2 text-center">
            {phase === "start" && failed && <p role="alert">素材加载失败。</p>}
            {phase === "start" && !bitmaps && !failed && <p role="status">正在准备标本… {progress} / {total}</p>}
            {phase === "start" && instructions && <p className="max-w-[15rem] text-xs leading-relaxed text-bone-dim">{instructions}</p>}
            {phase === "start" && bitmaps && <button type="button" className={playButton} onClick={begin}>开始</button>}
            {phase === "paused" && <button type="button" className={playButton} onClick={() => {
              unlockAudio(); update("playing"); canvas.current?.focus({ preventScroll: true });
            }}>继续</button>}
            <button type="button" className={playButton} onClick={onRepick}>换一套波波</button>
          </div>
        )}
      </div>
      {round && phase === "result" && renderResult(round, begin)}
    </div>
  );
}
