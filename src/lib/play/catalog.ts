export const NINJA_MODES = ["ninja-classic", "ninja-arcade", "ninja-zen"] as const;
export type NinjaMode = (typeof NINJA_MODES)[number] | "ninja-timed" | "ninja-daily";

export const GAMES = {
  merge: { name: "合成大波波", description: "投下波波，让两个同级标本合成更大的一个。", modes: ["merge"] },
  ninja: { name: "波波忍者", description: "划开飞起的波波，连切得分，记得避开炸弹。", modes: ["ninja-classic", "ninja-arcade", "ninja-timed"] },
  runner: { name: "波波酷跑", description: "带着你的波波穿过展厅，跳跃、滑铲、收集金币。", modes: ["runner-endless"] },
  tank: { name: "波波动荡", description: "给坦克换上波波涂装，在迷阵里用反弹炮弹击败对手。", modes: [] },
} as const;

export type GameId = keyof typeof GAMES;
export const GAME_IDS = Object.keys(GAMES) as GameId[];
export function isGameId(value: string): value is GameId {
  return Object.hasOwn(GAMES, value);
}

export const MODE_LABELS = {
  merge: "合成大波波",
  "ninja-classic": "经典",
  "ninja-timed": "旧版限时",
  "ninja-arcade": "街机",
  "ninja-zen": "禅模式",
  "runner-endless": "无尽",
  "merge-daily": "今日挑战",
  "ninja-daily": "今日挑战",
  "runner-daily": "今日挑战",
  "g1-test": "框架测试",
} as const;
export type ScoreMode = keyof typeof MODE_LABELS;
export type DailyMode = Extract<ScoreMode, `${GameId}-daily`>;

export type ExtraSlot = { key: string; label: string };
export type PickerConfig = {
  min: number;
  max: number;
  ordered: boolean;
  circular: boolean;
  labels?: readonly string[];
  lastSelectedLabel?: boolean;
  extras?: readonly ExtraSlot[];
};

export const PICKERS: Record<GameId, PickerConfig> = {
  merge: {
    min: 5, max: 11, ordered: true, circular: true, lastSelectedLabel: true,
    labels: Array.from({ length: 11 }, (_, i) => i === 0 ? "等级 1（最小）" : `等级 ${i + 1}`),
  },
  ninja: { min: 3, max: 8, ordered: false, circular: true, extras: [{ key: "bomb", label: "炸弹" }] },
  tank: { min: 1, max: 1, ordered: false, circular: false, labels: ["坦克涂装"] },
  runner: {
    min: 1, max: 1, ordered: false, circular: true, labels: ["主角"],
    extras: [...Array.from({ length: 3 }, (_, i) => ({ key: `coin${i + 1}`, label: `金币 ${i + 1}` })), { key: "partner", label: "伙伴" }],
  },
};

export const TEST_PICKER: PickerConfig = {
  min: 1, max: 3, ordered: true, circular: true, labels: ["波波 1", "波波 2", "波波 3"],
  extras: [{ key: "extra", label: "备用波波" }],
};
