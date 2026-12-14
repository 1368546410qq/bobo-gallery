import { SCORE_RULES } from "@/lib/play/scoring";
import type { NinjaMode } from "@/lib/play/catalog";
import { seededRandom } from "@/lib/play/random";
import { BLADE, EFFECTS, MODES, SCORING, WAVES, bladeThreshold, type BladeDevice } from "./tuning";
import { createWaveDirector, SPECIALS, type Special, type WaveTarget } from "./waves";

export type Point = { x: number; y: number };
export type Field = { width: number; height: number };
export type Target = Point & {
  prevX: number; prevY: number; prevAngle: number;
  vx: number; vy: number; radius: number; angle: number; spin: number;
  asset: number; bomb: boolean;
  special?: Special; slices?: number;
};
export type Cut = { target: Target; direction: number; normal: Point; points: number; critical: boolean; split: boolean; regained: boolean };
export type MissMark = Point & { until: number };
export type NinjaStats = {
  fruit: number; missed: number; bombs: number; criticals: number; bestCombo: number;
  regained: number; pomegranateSlices: number; specials: Record<Special, number>; byAsset: number[];
};
type SliceInput = { device?: BladeDevice; assist?: boolean; timeMs?: number };
type Graze = { target: Target; direction: number; timeMs: number; deadline: number };
export const TIMED_SECONDS = SCORE_RULES["ninja-timed"].maxMs / 1000;

export function cutRate({ fruit, missed }: Pick<NinjaStats, "fruit" | "missed">) {
  return fruit + missed ? fruit / (fruit + missed) : null;
}

export function roundSeconds(mode: NinjaMode) {
  switch (mode) {
    case "ninja-classic": return null;
    case "ninja-zen": return MODES.zenSeconds;
    case "ninja-timed": return TIMED_SECONDS;
    default: return MODES.arcadeSeconds;
  }
}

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

function cutDepth(from: Point, to: Point, circle: Point & { radius: number }) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const offset = ((circle.x - from.x) * dx + (circle.y - from.y) * dy) / (dx * dx + dy * dy);
  const t = Math.max(0, Math.min(1, offset));
  return 1 - Math.hypot(from.x + dx * t - circle.x, from.y + dy * t - circle.y) / circle.radius;
}

function crossesCore(from: Point, to: Point, target: Target, speed: number) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const ox = target.x - from.x, oy = target.y - from.y;
  // Use the cut's direction through the fruit so coalesced samples do not downgrade a direct stroke at entry.
  return ox * dx + oy * dy >= 0 && Math.abs(ox * dy - oy * dx) <= target.radius * BLADE.centralRadius * speed + 1e-7;
}

export function createNinjaSimulation(mode: NinjaMode, field: Field, fruitCount: number, random = Math.random) {
  const classic = mode === "ninja-classic";
  const arcade = mode === "ninja-arcade" || mode === "ninja-daily";
  const duration = roundSeconds(mode);
  const scoreCap = mode === "ninja-zen" ? MODES.zenScoreCap : SCORE_RULES[mode].maxScore;
  const director = createWaveDirector(seededRandom(Math.floor(random() * 2 ** 32)), fruitCount, mode !== "ninja-zen",
    classic ? ["pomegranate"] : mode === "ninja-zen" ? [] : SPECIALS);
  const targets = new Set<Target>();
  const missMarks: MissMark[] = [];
  let elapsed = 0;
  let score = 0;
  let misses = 0;
  let roundOver = false;
  let chain = 0;
  let bombEnd = Infinity;
  let lastFruitMs = -Infinity;
  const grazes = new Map<Target, Graze>();
  const effects = { pomegranate: 0, freeze: 0, frenzy: 0, double: 0 };
  const stats: NinjaStats = {
    fruit: 0, missed: 0, bombs: 0, criticals: 0, bestCombo: 0,
    regained: 0, pomegranateSlices: 0, specials: { pomegranate: 0, freeze: 0, frenzy: 0, double: 0 },
    byAsset: Array<number>(fruitCount).fill(0),
  };
  let nextRegain: number = SCORING.regainEvery;
  let pomegranate: { target: Target; direction: number; until: number } | null = null;

  function active(special: Special) {
    return elapsed < effects[special] - 1e-7;
  }

  function spawn({ x: lane, apexX, peak, radius, angle, spin, asset, bomb, special }: WaveTarget) {
    const x = lane * field.width, y = field.height + radius + 2;
    const gravity = field.height * WAVES.gravity;
    const vy = -Math.sqrt(2 * gravity * (y - field.height * peak));
    targets.add({ x, y, prevX: x, prevY: y, angle, prevAngle: angle, radius,
      vx: (apexX * field.width - x) / (-vy / gravity), vy, spin, asset, bomb, special });
  }

  function resolveCut(target: Target, direction: number, cuts: Cut[], central = false) {
    grazes.delete(target);
    let points = 0, critical = false, split = true, regained = false;
    const special = target.special;
    if (target.bomb) {
      stats.bombs++;
      if (classic) bombEnd = elapsed + BLADE.bombEndSeconds;
      else points = -Math.min(score, SCORING.bombPenalty);
      chain = 0;
    } else {
      if (special && !target.slices) stats.specials[special]++;
      const multiplier = active("double") ? EFFECTS.double.multiplier : 1;
      if (special === "pomegranate") {
        stats.pomegranateSlices++;
        if (!target.slices) {
          pomegranate = { target, direction, until: elapsed + EFFECTS.pomegranate.seconds };
          effects.pomegranate = pomegranate.until;
        }
        target.slices = (target.slices ?? 0) + 1;
        split = false;
        points = EFFECTS.pomegranate.points;
      } else {
        if (special) effects[special] = elapsed + EFFECTS[special].seconds;
        chain++;
        stats.bestCombo = Math.max(chain, stats.bestCombo);
        critical = central || random() < BLADE.criticalChance;
        if (critical) stats.criticals++;
        const bonus = chain === SCORING.comboStart ? SCORING.comboBonus : chain > SCORING.comboStart ? SCORING.comboExtra : 0;
        points = SCORING.fruit + bonus + (critical ? BLADE.criticalBonus : 0);
      }
      if (split) {
        stats.fruit++;
        stats.byAsset[target.asset]++;
      }
      points = Math.min(scoreCap - score, points * multiplier);
    }
    if (split) targets.delete(target);
    score += points;
    if (classic && score >= nextRegain) {
      nextRegain += SCORING.regainEvery;
      if (misses) { misses--; regained = true; stats.regained++; }
    }
    cuts.push({ target, direction, normal: { x: -Math.sin(direction), y: Math.cos(direction) }, points, critical, split, regained });
  }

  function flushGrazes(expired: (graze: Graze) => boolean, cuts: Cut[]) {
    for (const graze of grazes.values()) {
      if (bombEnd !== Infinity) break;
      if (expired(graze)) resolveCut(graze.target, graze.direction, cuts);
    }
  }

  function endStroke() {
    const cuts: Cut[] = [];
    flushGrazes(() => true, cuts);
    lastFruitMs = -Infinity;
    return cuts;
  }

  return {
    targets, field, missMarks, stats,
    get elapsed() { return elapsed; },
    get score() { return score; },
    get misses() { return misses; },
    get roundOver() { return roundOver; },
    get combo() { return chain >= SCORING.comboStart ? chain : 0; },
    get powerups() {
      return SPECIALS.filter(active).map((kind) => ({ kind, remaining: effects[kind] - elapsed }));
    },
    beginStroke() { const cuts = endStroke(); chain = 0; return cuts; },
    endStroke,
    resize(width: number, height: number) {
      const sx = width / field.width, sy = height / field.height;
      for (const target of targets) {
        target.prevX = target.x *= sx;
        target.prevY = target.y *= sy;
        target.vx *= sx;
        target.vy *= sy;
      }
      for (const mark of missMarks) { mark.x *= sx; mark.y *= sy; }
      field.width = width;
      field.height = height;
    },
    step(seconds: number) {
      const cuts: Cut[] = [];
      if (roundOver) return cuts;
      elapsed += seconds;
      flushGrazes((graze) => elapsed > graze.deadline, cuts);
      if (bombEnd !== Infinity) {
        roundOver = elapsed >= bombEnd - 1e-7;
        return cuts;
      }
      if (duration !== null && elapsed >= duration - 1e-7) {
        flushGrazes(() => true, cuts);
        elapsed = duration;
        roundOver = true;
        return cuts;
      }
      const frenzy = active("frenzy");
      const rate = frenzy ? WAVES.frenzyRate : 1;
      const finaleAt = arcade ? MODES.arcadeSeconds - WAVES.finaleSeconds : Infinity;
      if (pomegranate && elapsed >= pomegranate.until - 1e-7) {
        const { target, direction } = pomegranate;
        targets.delete(target);
        stats.fruit++;
        stats.byAsset[target.asset]++;
        cuts.push({ target, direction, normal: { x: -Math.sin(direction), y: Math.cos(direction) }, points: 0,
          critical: false, split: true, regained: false });
        pomegranate = null;
      }
      for (const launch of director.advance(elapsed, rate, finaleAt, frenzy)) {
        if (targets.size >= WAVES.maxTargets) break;
        spawn(launch);
      }
      const motion = seconds * (active("freeze") ? EFFECTS.freeze.scale : 1) *
        (active("pomegranate") ? EFFECTS.pomegranate.scale : 1);
      while (missMarks.length && missMarks[0].until <= elapsed) missMarks.shift();
      for (const target of targets) {
        target.prevX = target.x;
        target.prevY = target.y;
        target.prevAngle = target.angle;
        if (target === pomegranate?.target) continue;
        target.vy += field.height * WAVES.gravity * motion;
        target.x += target.vx * motion;
        target.y += target.vy * motion;
        target.angle += target.spin * motion;
        if (target.vy <= 0 || target.y - target.radius <= field.height) continue;
        if (grazes.has(target)) continue;
        targets.delete(target);
        if (target.bomb) continue;
        stats.missed++;
        missMarks.push({ x: Math.max(18, Math.min(field.width - 18, target.x)), y: field.height - 26, until: elapsed + SCORING.missMarkSeconds });
        if (classic && !target.special && ++misses === SCORING.maxMisses) {
          roundOver = true;
          break;
        }
      }
      return cuts;
    },
    slash(from: Point, to: Point, durationMs: number, { device = "mouse", assist = false, timeMs = elapsed * 1000 }: SliceInput = {}): Cut[] {
      if (roundOver || bombEnd !== Infinity) return [];
      const dx = to.x - from.x, dy = to.y - from.y;
      const duration = Math.max(1, durationMs);
      const distance = Math.hypot(dx, dy);
      if (distance * 1000 < bladeThreshold(device, assist) * duration) return [];
      const hits: { target: Target; entry: number; shallow: boolean; central: boolean }[] = [];
      for (const target of targets) {
        const circle = { x: target.x, y: target.y, radius: target.radius * (target.bomb ? BLADE.bombRadius : BLADE.fruitRadius[device]) };
        if (target.special === "pomegranate" && target.slices && Math.hypot(from.x - circle.x, from.y - circle.y) < circle.radius) continue;
        const entry = contactTime(from, to, circle);
        if (entry !== null) hits.push({
          target, entry,
          shallow: target.bomb && cutDepth(from, to, circle) <= BLADE.grazeDepth,
          central: !target.bomb && crossesCore(from, to, target, distance),
        });
      }
      hits.sort((a, b) => a.entry - b.entry);
      const direction = Math.atan2(dy, dx);
      const cuts: Cut[] = [];
      for (const { target, entry, shallow, central } of hits) {
        const hitMs = timeMs - (1 - entry) * duration;
        flushGrazes((graze) => hitMs - graze.timeMs > BLADE.grazeMs, cuts);
        if (bombEnd !== Infinity) break;
        if (!targets.has(target)) continue;
        if (shallow) {
          if (hitMs - lastFruitMs <= BLADE.grazeMs) grazes.delete(target);
          else if (!grazes.has(target)) grazes.set(target, {
            target, direction, timeMs: hitMs, deadline: elapsed + BLADE.grazeMs / 1000,
          });
          continue;
        }
        if (!target.bomb) {
          lastFruitMs = hitMs;
          for (const graze of grazes.values()) {
            if (hitMs - graze.timeMs <= BLADE.grazeMs) grazes.delete(graze.target);
          }
        }
        resolveCut(target, direction, cuts, central);
        if (bombEnd !== Infinity) break;
      }
      return cuts;
    },
  };
}
