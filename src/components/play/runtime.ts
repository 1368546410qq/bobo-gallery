import type { GameAsset } from "./assets";
import type { PlaySet } from "@/lib/play/share";

export type GamePointer = {
  type: "down" | "move" | "up" | "cancel";
  x: number; y: number; id: number; pointerType: string; timeMs: number;
};
export type GameControls = {
  setScore: (score: number) => void;
  finish: () => void;
  sound: (pitch?: number) => void;
  reducedMotion: boolean;
};
export type GameRun = {
  resize?: (width: number, height: number) => void;
  step: (seconds: number) => void;
  draw: (ctx: CanvasRenderingContext2D, interpolation: number) => void;
  pointer?: (event: GamePointer) => void;
  key?: (key: string, down: boolean) => boolean;
  paused?: () => void;
  dispose?: () => void;
};
export type GameProgram = {
  width: number;
  height: number;
  assetPixels: number;
  maxDurationMs?: number;
  create: (assets: GameAsset[], controls: GameControls, set: PlaySet) => GameRun;
};

export const STEP_SECONDS = 1 / 60;

export function tone(context: AudioContext | null, pitch = 440) {
  if (!context || context.state !== "running") return;
  const t = context.currentTime;
  const oscillator = context.createOscillator(), gain = context.createGain();
  oscillator.frequency.setValueAtTime(pitch, t);
  gain.gain.setValueAtTime(0.035, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(t);
  oscillator.stop(t + 0.14);
}
