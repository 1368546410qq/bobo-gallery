export const BLADE = {
  speed: { mouse: 420, touch: 245, pen: 310 },
  assistScale: 0.7,
  fruitRadius: { mouse: 1.05, touch: 1.12, pen: 1 },
  bombRadius: 0.9,
  grazeDepth: 0.25,
  grazeMs: 40,
  trailSeconds: 0.12,
  trailWidth: 9,
  trailSamples: 64,
  hoverIdleMs: 100,
  criticalChance: 0.08,
  centralRadius: 0.15,
  criticalBonus: 10,
  hitStopMs: 40,
  bombEndSeconds: 0.25,
} as const;

export type BladeDevice = keyof typeof BLADE.speed;

export function bladeDevice(pointerType: string): BladeDevice {
  return pointerType === "touch" || pointerType === "pen" ? pointerType : "mouse";
}

export function bladeThreshold(device: BladeDevice, assist: boolean) {
  return BLADE.speed[device] * (assist ? BLADE.assistScale : 1);
}

export const WAVES = {
  first: 0.35,
  unlock: [15, 45],
  bombGrace: 6,
  breathEvery: 30,
  breathSeconds: 2.5,
  interval: 1.65,
  intervalRamp: 0.017,
  minInterval: 0.66,
  maxTargets: 24,
  gravity: 1.05,
  specialFirst: 8,
  specialEvery: 7,
  frenzyRate: 1.75,
  frenzyStreamSeconds: 0.22,
  rowDelaySeconds: 0.12,
  rapidDelaySeconds: 0.25,
  finaleSeconds: 10,
  finaleRate: 1.5,
} as const;

export const EFFECTS = {
  pomegranate: { seconds: 1.5, scale: 0.6, points: 2 },
  freeze: { seconds: 5, scale: 0.5 },
  frenzy: { seconds: 5 },
  double: { seconds: 8, multiplier: 2 },
} as const;

export const SCORING = {
  fruit: 10, comboStart: 3, comboBonus: 15, comboExtra: 5,
  bombPenalty: 10, maxMisses: 3, regainEvery: 100, missMarkSeconds: 0.6,
} as const;

export const MODES = {
  arcadeSeconds: 60, zenSeconds: 90, dailySlots: 6,
  zenScoreCap: 50_000,
} as const;

export const PRESENTATION = {
  comboSeconds: 0.85,
  bombFlashMs: 250,
  timedBombFlashMs: 500,
  bombSlowScale: 0.5,
  bombSlowMs: 250,
  comboShake: 4,
  comboShakeMs: 160,
  comboShakeThreshold: 5,
  bombShake: 12,
  bombShakeMs: 220,
  halfSpeed: 185,
  halfSeconds: 0.9,
  stainSeconds: 2,
  aimStep: 42,
  keyboardCooldown: 0.12,
  powerupProgressSteps: 20,
} as const;

export const ACHIEVEMENT_GOALS = {
  longCombo: 6, criticals: 20, classicSeconds: 180,
  accuracyPercent: 95, accuracyMinTargets: 20, harvest: 50, arcadeScore: 1_000,
} as const;
