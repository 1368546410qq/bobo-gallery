import type { GameAsset } from "./assets";
import type { PlaySet } from "@/lib/play/share";
import type { Juice } from "./juice";
import type { PlaySettings } from "./settings";

export type GamePointer = {
  type: "down" | "move" | "up" | "cancel";
  x: number; y: number; id: number; pointerType: string; timeMs: number;
};
export type GameControls = {
  setScore: (score: number) => void;
  finish: () => void;
  sound: (pitch?: number | ToneOptions) => void;
  note: () => number;
  juice: Juice;
  settings: Readonly<PlaySettings>;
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
  create: (assets: GameAsset[], controls: GameControls, set: PlaySet, random: () => number) => GameRun;
};

export const STEP_SECONDS = 1 / 60;

export type ToneOptions = {
  pitch?: number; slideTo?: number; wave?: "sine" | "triangle" | "square"; attack?: number; decay?: number;
  noise?: boolean; gain?: number;
};
const SOUND = { voices: 8, root: 330, resetSeconds: 1.2, scale: [0, 2, 4, 7, 9], gain: 0.07, attack: 0.005, decay: 0.13 };

export function makeNoteSequence() {
  let last = -Infinity, index = 0;
  return (seconds: number) => {
    index = seconds - last > SOUND.resetSeconds ? 0 : Math.min(index + 1, SOUND.scale.length * 2 - 1);
    last = seconds;
    const semitones = SOUND.scale[index % SOUND.scale.length] + 12 * Math.floor(index / SOUND.scale.length);
    return SOUND.root * 2 ** (semitones / 12);
  };
}

export function createSound() {
  const voices: AudioScheduledSourceNode[] = [];
  let noise: AudioBuffer | undefined;
  return (context: AudioContext | null, volume: number, input: number | ToneOptions = 440) => {
    if (!context || context.state !== "running" || volume <= 0) return;
    const options = typeof input === "number" ? { pitch: input } : input;
    const { pitch = 440, slideTo, wave = "sine", attack = SOUND.attack, decay = SOUND.decay, gain = 1 } = options;
    const t = context.currentTime;
    const end = t + attack + decay;
    let source: AudioScheduledSourceNode;
    if (options.noise) {
      if (!noise) {
        noise = context.createBuffer(1, context.sampleRate / 2, context.sampleRate);
        const samples = noise.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      }
      const buffer = context.createBufferSource();
      buffer.buffer = noise;
      buffer.loop = true;
      source = buffer;
    } else {
      const oscillator = context.createOscillator();
      oscillator.type = wave;
      oscillator.frequency.setValueAtTime(pitch, t);
      if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, end);
      source = oscillator;
    }
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0.0001, t);
    envelope.gain.linearRampToValueAtTime(SOUND.gain * gain * volume / 100, t + attack);
    envelope.gain.exponentialRampToValueAtTime(0.0001, end);
    if (voices.length >= SOUND.voices) voices.shift()?.stop(t);
    voices.push(source);
    source.onended = () => {
      const i = voices.indexOf(source);
      if (i >= 0) voices.splice(i, 1);
      source.disconnect();
      envelope.disconnect();
    };
    source.connect(envelope).connect(context.destination);
    source.start(t);
    source.stop(end);
  };
}
