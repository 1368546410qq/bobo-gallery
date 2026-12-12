import { SCORE_RULES } from "@/lib/play/scoring";
import type { NinjaMode } from "@/lib/play/catalog";

export type Point = { x: number; y: number };
export type Field = { width: number; height: number };
export type Target = Point & {
  prevX: number; prevY: number; prevAngle: number;
  vx: number; vy: number; radius: number; angle: number; spin: number;
  asset: number; bomb: boolean;
};
export type Cut = { target: Target; direction: number };
export const TIMED_SECONDS = SCORE_RULES["ninja-timed"].maxMs / 1000;
const MAX_TARGETS = 24;
const MIN_CUT_SPEED = 420;

/** The first intersection along the continuous segment, including a start inside the circle. */
export function contactTime(from: Point, to: Point, circle: Point & { radius: number }): number | null {
  const dx = to.x - from.x, dy = to.y - from.y;
  const ox = from.x - circle.x, oy = from.y - circle.y;
  const c = ox * ox + oy * oy - circle.radius ** 2;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy;
  if (!a) return null;
  const b = ox * dx + oy * dy;
  const discriminant = b * b - a * c;
  if (discriminant < 0) return null;
  const entry = (-b - Math.sqrt(discriminant)) / a;
  return entry >= 0 && entry <= 1 ? entry : null;
}

export function createNinjaSimulation(mode: NinjaMode, field: Field, fruitCount: number, random = Math.random) {
  const timed = mode === "ninja-timed";
  const targets = new Set<Target>();
  let elapsed = 0;
  let nextWave = 0.35;
  let score = 0;
  let misses = 0;
  let roundOver = false;
  let chain = 0;

  function spawnWave() {
    const fruitInWave = Math.min(8, 2 + Math.floor(elapsed / 12) + Math.floor(random() * 2));
    const bombInWave = elapsed >= 4 && random() < Math.min(0.55, 0.2 + elapsed / 180);
    const count = fruitInWave + Number(bombInWave);
    const floor = field.height;
    const gravity = floor * 1.05;
    const spacing = field.width / count;
    const bombIndex = bombInWave ? Math.floor(random() * count) : -1;

    for (let i = 0; i < count && targets.size < MAX_TARGETS; i++) {
      const radius = 39 + random() * 16;
      const x = Math.max(radius, Math.min(field.width - radius, spacing * (i + 0.5 + (random() - 0.5) * 0.55)));
      const y = floor + radius + 2;
      const peak = floor * (0.27 + random() * 0.21);
      const angle = random() * Math.PI * 2;
      targets.add({
        x, y, prevX: x, prevY: y, angle, prevAngle: angle, radius,
        vx: (field.width / 2 - x) * (0.26 + random() * 0.14),
        vy: -Math.sqrt(2 * gravity * (y - peak)),
        spin: (random() - 0.5) * 4,
        asset: Math.floor(random() * fruitCount),
        bomb: i === bombIndex,
      });
    }
  }

  return {
    targets, field,
    get elapsed() { return elapsed; },
    get score() { return score; },
    get misses() { return misses; },
    get roundOver() { return roundOver; },
    get combo() { return chain >= 3 ? chain : 0; },
    beginStroke() { chain = 0; },
    resize(width: number, height: number) {
      const sx = width / field.width, sy = height / field.height;
      for (const target of targets) {
        target.prevX = target.x *= sx;
        target.prevY = target.y *= sy;
        target.vx *= sx;
        target.vy *= sy;
      }
      field.width = width;
      field.height = height;
    },
    step(seconds: number) {
      if (roundOver) return;
      elapsed += seconds;
      if (timed && elapsed >= TIMED_SECONDS - 1e-7) {
        elapsed = TIMED_SECONDS;
        roundOver = true;
        return;
      }
      if (elapsed >= nextWave) {
        spawnWave();
        nextWave = elapsed + Math.max(0.66, 1.65 - elapsed * 0.017);
      }
      for (const target of targets) {
        target.prevX = target.x;
        target.prevY = target.y;
        target.prevAngle = target.angle;
        target.vy += field.height * 1.05 * seconds;
        target.x += target.vx * seconds;
        target.y += target.vy * seconds;
        target.angle += target.spin * seconds;
        if (target.vy <= 0 || target.y - target.radius <= field.height) continue;
        targets.delete(target);
        if (!timed && !target.bomb && ++misses === 3) {
          roundOver = true;
          break;
        }
      }
    },
    slash(from: Point, to: Point, durationMs: number): Cut[] {
      if (roundOver) return [];
      const dx = to.x - from.x, dy = to.y - from.y;
      if (Math.hypot(dx, dy) * 1000 < MIN_CUT_SPEED * Math.max(4, durationMs)) return [];
      const hits: { target: Target; entry: number }[] = [];
      for (const target of targets) {
        const entry = contactTime(from, to, target);
        if (entry !== null) hits.push({ target, entry });
      }
      hits.sort((a, b) => a.entry - b.entry);
      const direction = Math.atan2(dy, dx);
      const cuts: Cut[] = [];
      for (const { target } of hits) {
        targets.delete(target);
        cuts.push({ target, direction });
        if (target.bomb) {
          if (!timed) { roundOver = true; break; }
          score = Math.max(0, score - 10);
        } else {
          chain++;
          const bonus = chain === 3 ? 15 : chain > 3 ? 5 : 0;
          score = Math.min(SCORE_RULES[mode].maxScore, score + 10 + bonus);
        }
      }
      return cuts;
    },
  };
}
