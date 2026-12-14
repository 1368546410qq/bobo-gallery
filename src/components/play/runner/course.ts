import { ROUTE } from "./tuning";

export type Power = "magnet" | "shield" | "boost";
export type Obstacle = { x: number; width: number; bottom: number; height: number; style: "plinth" | "rope" | "lamp" | "beam" };
export type Platform = { x: number; width: number; top: number; amplitude: number };
export type Chunk = {
  id: string;
  tier?: 0 | 1 | 2 | 3;
  guide?: string;
  obstacles?: readonly Obstacle[];
  gaps?: readonly { x: number; width: number }[];
  platforms?: readonly Platform[];
  pads?: readonly { x: number; width: number }[];
  coins: readonly (readonly [x: number, altitude: number])[];
  power?: { x: number; altitude: number; kind: Power };
};

export const CHUNK_LENGTH = 1200;
export const ENDLESS_MAX_SPEED = 610;
const plinth = (x: number, height = 52): Obstacle => ({ x, width: 62, bottom: 0, height, style: "plinth" });
const rope = (x: number): Obstacle => ({ x, width: 50, bottom: 0, height: 43, style: "rope" });
const beam = (x: number): Obstacle => ({ x, width: 112, bottom: 39, height: 132, style: "beam" });
const lamp = (x: number): Obstacle => ({ x, width: 88, bottom: 43, height: 134, style: "lamp" });
const coins = (x: number, altitudes: number[]): Chunk["coins"] => altitudes.map((y, i) => [x + i * 52, y]);
const low = [18, 18, 18];
const arc = [50, 96, 122, 99, 49];
const high = [72, 121, 148, 126, 74];
const gap = (x: number, width: number) => ({ x, width });
const pad = (x: number, width = 58) => ({ x, width });
const lift = (x: number, width: number, top: number, amplitude = 0): Platform => ({ x, width, top, amplitude });
const breath = (id: string, x: number, altitude: number) => ({ id, tier: 0, coins: coins(x, Array<number>(8).fill(altitude)) } as const);

export const STAGES = [
  {
    name: "展厅走廊", speed: 345, goal: 4800,
    sky: "#181411", far: "#211a16", near: "#30251e",
    chunks: [
      { id: "display", tier: 1, guide: "跟着金币跳过展台", obstacles: [plinth(495)], coins: coins(348, [44, 87, 116, 125, 105, 55]) },
      { id: "ropes", tier: 2, obstacles: [rope(430), rope(879)], coins: coins(340, [46, 96, 108, 90, 46]), power: { x: 690, altitude: 38, kind: "magnet" } },
      { id: "plinths", tier: 2, obstacles: [plinth(448, 63), plinth(790)], coins: [...coins(352, [57, 107, 132]), ...coins(700, [60, 112, 128])] },
      { id: "coat-check", tier: 1, obstacles: [rope(500)], coins: coins(400, arc) },
      { id: "small-step", tier: 1, platforms: [lift(500, 160, 36)], coins: coins(451, arc) },
      { id: "foyer", tier: 1, obstacles: [plinth(640, 42)], coins: coins(531, arc) },
      { id: "first-pad", tier: 1, guide: "踩上金色跳垫", pads: [pad(445)], obstacles: [rope(548)], coins: coins(480, high) },
      { id: "alcove", tier: 2, obstacles: [plinth(343), rope(824)], coins: [...coins(236, arc), ...coins(719, arc)] },
      { id: "display-gap", tier: 3, gaps: [gap(500, 118)], coins: coins(441, arc) },
      { id: "little-lift", tier: 3, gaps: [gap(518, 145)], platforms: [lift(540, 92, 55, 14)], coins: coins(451, high) },
      { id: "bench", tier: 3, obstacles: [rope(340), plinth(793, 68)], coins: [...coins(244, arc), ...coins(688, high)] },
      breath("hall-break", 355, 24), breath("ticket-break", 430, 32),
    ],
  },
  {
    name: "库房", speed: 412, goal: 7200,
    sky: "#131714", far: "#1b221d", near: "#263229",
    chunks: [
      { id: "lamp", tier: 1, guide: "按住滑铲穿过吊灯", obstacles: [lamp(455), plinth(825)], coins: [...coins(444, [18, 18, 18]), ...coins(716, [53, 106, 125])], power: { x: 670, altitude: 38, kind: "shield" } },
      { id: "storeroom-gap", tier: 2, gaps: [{ x: 483, width: 172 }], coins: coins(405, [82, 114, 132, 128, 104, 65]) },
      { id: "beam", tier: 2, obstacles: [rope(370), beam(810)], coins: [...coins(292, [63, 102, 110]), ...coins(804, [18, 18, 18])] },
      { id: "loading-step", tier: 1, platforms: [lift(410, 235, 55)], obstacles: [plinth(795)], coins: [...coins(405, arc), ...coins(704, arc)] },
      { id: "pallets", tier: 1, obstacles: [plinth(390, 64), plinth(812, 65)], coins: [...coins(280, arc), ...coins(705, arc)] },
      { id: "service-pit", tier: 1, guide: "离地后还可以跳一次", gaps: [gap(460, 188)], coins: coins(420, high) },
      { id: "loading-pad", tier: 1, pads: [pad(397)], gaps: [gap(492, 200)], coins: coins(469, high) },
      { id: "crane", tier: 3, obstacles: [beam(354), lamp(832)], platforms: [lift(558, 120, 45, 16)], coins: [...coins(355, low), ...coins(827, low)] },
      { id: "freight-lift", tier: 3, gaps: [gap(468, 235)], platforms: [lift(535, 118, 70, 29)], coins: coins(434, high) },
      { id: "pallet-pit", tier: 3, obstacles: [plinth(360, 60)], gaps: [gap(580, 182)], coins: coins(526, high) },
      { id: "cold-room", tier: 3, obstacles: [lamp(420), rope(848)], pads: [pad(720)], coins: [...coins(414, low), ...coins(771, high)] },
      breath("stock-break", 355, 30), breath("labels-break", 430, 24),
    ],
  },
  {
    name: "屋顶夜跑", speed: 485, goal: 9600,
    sky: "#14151e", far: "#1c1e2a", near: "#2a2d3a",
    chunks: [
      { id: "lift", tier: 1, guide: "用二段跳越过升降台", gaps: [{ x: 440, width: 270 }], platforms: [{ x: 495, width: 136, top: 70, amplitude: 34 }],
        obstacles: [plinth(940, 65)], coins: [...coins(390, [78, 118, 145, 158, 145, 108]), [945, 122]] },
      { id: "roof-beam", tier: 2, obstacles: [beam(347), rope(910)], gaps: [{ x: 646, width: 146 }], coins: [...coins(347, [18, 18, 18]), ...coins(640, [98, 128, 132, 118])],
        power: { x: 530, altitude: 40, kind: "boost" } },
      { id: "roof-crossing", tier: 2, obstacles: [plinth(384, 69), lamp(849)], gaps: [{ x: 540, width: 145 }],
        platforms: [{ x: 561, width: 90, top: 76, amplitude: 26 }], coins: [...coins(363, [88, 130, 153, 175, 166, 130]), ...coins(849, [18, 18, 18])] },
      { id: "vents", tier: 1, obstacles: [plinth(450, 67), plinth(838, 64)], coins: [...coins(351, high), ...coins(734, arc)] },
      { id: "landing-pad", tier: 1, pads: [pad(405, 70)], gaps: [gap(500, 250)], coins: coins(496, high) },
      { id: "roof-steps", tier: 1, gaps: [gap(515, 198)], platforms: [lift(546, 125, 90)], coins: coins(462, high) },
      { id: "canopy", tier: 1, obstacles: [lamp(455), beam(815)], coins: [...coins(445, low), ...coins(812, low)] },
      { id: "double-span", tier: 3, gaps: [gap(355, 152), gap(701, 162)], coins: [...coins(281, arc), ...coins(675, high)] },
      { id: "tower-crane", tier: 3, gaps: [gap(460, 288)], platforms: [lift(508, 155, 82, 31)], obstacles: [lamp(916)], coins: [...coins(447, high), ...coins(914, low)] },
      { id: "solar-array", tier: 3, obstacles: [beam(340), plinth(826, 72)], platforms: [lift(550, 110, 68, 15)], coins: [...coins(336, low), ...coins(725, high)] },
      { id: "parapet", tier: 3, gaps: [gap(518, 248)], pads: [pad(420)], platforms: [lift(581, 90, 112, 22)], coins: coins(487, high) },
      breath("night-break", 355, 31), breath("skyline-break", 430, 24),
    ],
  },
] satisfies { name: string; speed: number; goal: number; sky: string; far: string; near: string; chunks: Chunk[] }[];

export type StageIndex = 0 | 1 | 2;
export type Course = StageIndex | "endless";
export const STAGE_IDS = [0, 1, 2] as const;
export const COURSE_NAME = "无尽模式";

export function stageFor(course: Course): { name: string; speed: number; goal: number; sky: string; far: string; near: string; chunks: readonly Chunk[] } {
  return STAGES[course === "endless" ? 0 : course];
}

export function endlessStage(meters: number): StageIndex {
  return meters >= ROUTE.stageMeters[1] ? 2 : meters >= ROUTE.stageMeters[0] ? 1 : 0;
}

export function endlessSpeed(meters: number) {
  return Math.min(ENDLESS_MAX_SPEED, ROUTE.endlessStartSpeed * (1 + ROUTE.speedGainPerKm * meters / 1000));
}

export function endlessPool(meters: number): readonly Chunk[] {
  return ROUTE.endlessMix[endlessStage(meters)].flatMap((weight, i) =>
    Array.from({ length: weight }, () => STAGES[i].chunks).flat());
}

export function selectChunk(pool: readonly Chunk[], index: number, recent: readonly string[], random: () => number,
  difficulty = chunkDifficulty(index * CHUNK_LENGTH / ROUTE.unitPerMeter, Infinity)) {
  const available = pool.filter(({ id }) => !recent.includes(id));
  const breathSection = index > 0 && index % ROUTE.breathEvery === ROUTE.breathEvery - 1;
  const active = available.filter((chunk) => chunk.tier !== 0);
  const rests = available.filter((chunk) => chunk.tier === 0);
  const weighted = active.flatMap((chunk) => Array<Chunk>(difficulty[(chunk.tier ?? 3) - 1]).fill(chunk));
  const choices = breathSection && rests.length ? rests : weighted.length ? weighted : active.length ? active : available;
  return choices[Math.floor(random() * choices.length)];
}

export function chunkDifficulty(meters: number, fraction: number) {
  return Number.isFinite(fraction)
    ? (fraction < ROUTE.introFraction ? [1, 0, 0] : fraction < ROUTE.challengeFraction ? [0, 1, 0] : [0, 1, 3])
    : ROUTE.endlessTiers[endlessStage(meters)];
}

export function routeCoins(authored: Chunk["coins"]): Chunk["coins"] {
  const markers: (readonly [number, number])[] = [[ROUTE.coinLeadX, ROUTE.coinLaneY], ...authored, [ROUTE.coinTailX, ROUTE.coinLaneY]];
  markers.sort(([a], [b]) => a - b);
  const trail: (readonly [number, number])[] = [markers[0]];
  for (let i = 1; i < markers.length; i++) {
    const [x, y] = markers[i];
    const [fromX, fromY] = markers[i - 1];
    const segments = Math.ceil((x - fromX) / ROUTE.coinSpacing);
    for (let n = 1; n < segments; n++) {
      trail.push([fromX + (x - fromX) * n / segments, fromY + (y - fromY) * n / segments]);
    }
    trail.push(markers[i]);
  }
  return trail;
}
