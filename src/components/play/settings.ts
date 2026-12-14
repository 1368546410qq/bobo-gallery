export type PlaySettings = {
  volume: number;
  music: boolean;
  vibration: boolean;
  shake: boolean;
  leftHand: boolean;
  assist: boolean;
  hoverCut: boolean;
  trail: "" | "red" | "stars" | "gold";
};

const KEY = "bobo:play:settings";

export const DEFAULT_SETTINGS: PlaySettings = {
  volume: 50, music: false, vibration: true, shake: true, leftHand: false, assist: false, hoverCut: false, trail: "",
};

export function readPlaySettings(): PlaySettings {
  const value = { ...DEFAULT_SETTINGS, shake: typeof matchMedia === "function" && !matchMedia("(prefers-reduced-motion: reduce)").matches };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<PlaySettings> | null;
    if (!saved) return value;
    for (const key of ["music", "vibration", "shake", "leftHand", "assist", "hoverCut"] as const) {
      if (typeof saved[key] === "boolean") value[key] = saved[key];
    }
    if (typeof saved.volume === "number" && Number.isFinite(saved.volume)) value.volume = Math.max(0, Math.min(100, saved.volume));
    if (saved.trail && ["red", "stars", "gold"].includes(saved.trail)) value.trail = saved.trail;
  } catch { /* Storage is optional. */ }
  return value;
}

export function savePlaySettings(settings: PlaySettings) {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* Storage is optional. */ }
}
