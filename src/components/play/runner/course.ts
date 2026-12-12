export type Power = "magnet" | "shield" | "boost";
export type Obstacle = { x: number; width: number; bottom: number; height: number; style: "plinth" | "rope" | "lamp" | "beam" };
export type Platform = { x: number; width: number; top: number; amplitude: number };
export type Chunk = {
  id: string;
  obstacles?: readonly Obstacle[];
  gaps?: readonly { x: number; width: number }[];
  platforms?: readonly Platform[];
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

export const STAGES = [
  {
    name: "展厅走廊", speed: 345, goal: 3600,
    sky: "#181411", far: "#211a16", near: "#30251e",
    chunks: [
      { id: "display", obstacles: [plinth(495)], coins: coins(348, [44, 87, 116, 125, 105, 55]) },
      { id: "ropes", obstacles: [rope(430), rope(879)], coins: coins(340, [46, 96, 108, 90, 46]), power: { x: 690, altitude: 38, kind: "magnet" } },
      { id: "plinths", obstacles: [plinth(448, 63), plinth(790)], coins: [...coins(352, [57, 107, 132]), ...coins(700, [60, 112, 128])] },
    ],
  },
  {
    name: "库房", speed: 412, goal: 4800,
    sky: "#131714", far: "#1b221d", near: "#263229",
    chunks: [
      { id: "lamp", obstacles: [lamp(455), plinth(825)], coins: [...coins(444, [18, 18, 18]), ...coins(716, [53, 106, 125])], power: { x: 670, altitude: 38, kind: "shield" } },
      { id: "storeroom-gap", gaps: [{ x: 483, width: 172 }], coins: coins(405, [82, 114, 132, 128, 104, 65]) },
      { id: "beam", obstacles: [rope(370), beam(810)], coins: [...coins(292, [63, 102, 110]), ...coins(804, [18, 18, 18])] },
    ],
  },
  {
    name: "屋顶夜跑", speed: 485, goal: 6000,
    sky: "#14151e", far: "#1c1e2a", near: "#2a2d3a",
    chunks: [
      { id: "lift", gaps: [{ x: 440, width: 270 }], platforms: [{ x: 495, width: 136, top: 70, amplitude: 34 }],
        obstacles: [plinth(940, 65)], coins: [...coins(390, [78, 118, 145, 158, 145, 108]), [945, 122]] },
      { id: "roof-beam", obstacles: [beam(347), rope(910)], gaps: [{ x: 646, width: 146 }], coins: [...coins(347, [18, 18, 18]), ...coins(640, [98, 128, 132, 118])],
        power: { x: 530, altitude: 40, kind: "boost" } },
      { id: "roof-crossing", obstacles: [plinth(384, 69), lamp(849)], gaps: [{ x: 540, width: 145 }],
        platforms: [{ x: 561, width: 90, top: 76, amplitude: 26 }], coins: [...coins(363, [88, 130, 153, 175, 166, 130]), ...coins(849, [18, 18, 18])] },
    ],
  },
] satisfies { name: string; speed: number; goal: number; sky: string; far: string; near: string; chunks: Chunk[] }[];

export type StageIndex = 0 | 1 | 2;
export type Course = StageIndex | "endless";
export const STAGE_IDS = [0, 1, 2] as const;
export const COURSE_NAME = "无尽模式";

export function stageFor(course: Course) {
  return STAGES[course === "endless" ? 2 : course];
}
