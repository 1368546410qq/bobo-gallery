import type { GameProgram } from "../runtime";
import { BONE, DIM, INK, drawBlade, drawTarget } from "./draw";
import { createNinjaSimulation, TIMED_SECONDS, type Point, type Target } from "./simulation";
import type { NinjaMode } from "@/lib/play/catalog";
import { SCORE_RULES } from "@/lib/play/scoring";

export type NinjaHud = { misses: number; seconds: number; combo: number; blast: number };
type Half = { target: Target; x: number; y: number; vx: number; vy: number; angle: number; offset: number; side: -1 | 1; life: number };
type Drop = Point & { vx: number; vy: number; radius: number; life: number; color: string };
type Stain = Point & { radius: number; life: number; color: string };
const TRAIL_TIME = 0.12;

export function makeNinjaProgram(mode: NinjaMode, width: number, height: number, showHud: (hud: NinjaHud) => void): GameProgram {
  return {
    width, height, assetPixels: 128, maxDurationMs: SCORE_RULES[mode].maxMs,
    create(assets, controls, set) {
      const fruitCount = set.slots.length;
      const bomb = set.extras.bomb ? assets.find(({ id }) => id === set.extras.bomb.id) : undefined;
      const field = { width, height };
      const game = createNinjaSimulation(mode, field, fruitCount);
      const trail: (Point & { born: number })[] = [];
      const halves: Half[] = [];
      const drops: Drop[] = [];
      const stains: Stain[] = [];
      let activePointer: number | null = null;
      let previous: (Point & { timestamp: number }) | null = null;
      let seconds = TIMED_SECONDS, combo = 0, misses = 0, blast = 0;
      let comboUntil = 0;
      let lastKeyboardCut = -1;
      const aim = { x: width / 2, y: height * 0.55 };
      let keyboard = false;

      function publish() { showHud({ misses, seconds, combo, blast }); }
      publish();

      function appendTrail(point: Point) {
        if (controls.reducedMotion) trail.length = 0;
        trail.push({ x: point.x, y: point.y, born: game.elapsed });
        if (trail.length > 32) trail.shift();
      }

      function slash(from: Point, to: Point, durationMs: number) {
        const cuts = game.slash(from, to, durationMs);
        if (!cuts.length) return;
        let hitBomb = false;
        let fruitCut = false;
        for (const { target, direction } of cuts) {
          if (target.bomb) {
            hitBomb = true;
            blast++;
            continue;
          }
          fruitCut = true;
          const color = assets[target.asset]?.color ?? BONE;
          if (controls.reducedMotion) continue;
          const nx = -Math.sin(direction), ny = Math.cos(direction);
          for (const side of [-1, 1] as const) {
            halves.push({
              target, side, offset: direction - target.angle,
              x: target.x + nx * side * 3, y: target.y + ny * side * 3,
              vx: target.vx * 0.48 + nx * side * 185,
              vy: target.vy * 0.35 + ny * side * 185 - 105,
              angle: target.angle, life: 0.9,
            });
          }
          if (halves.length > 48) halves.splice(0, halves.length - 48);
          stains.push({ x: target.x, y: target.y, color, radius: target.radius * 0.38, life: 2 });
          if (stains.length > 24) stains.shift();
          for (let i = 0; i < 7 && drops.length < 120; i++) {
            const drift = Math.random() * Math.PI * 2;
            const speed = 90 + Math.random() * 180;
            drops.push({ x: target.x, y: target.y, color, vx: Math.cos(drift) * speed,
              vy: Math.sin(drift) * speed - 35, radius: 2.5 + Math.random() * 5, life: 0.42 + Math.random() * 0.25 });
          }
        }
        if (fruitCut && game.combo) {
          combo = game.combo;
          comboUntil = game.elapsed + 0.85;
        }
        controls.setScore(game.score);
        controls.sound(hitBomb ? 135 : 430 + Math.min(combo, 8) * 30);
        if (hitBomb || combo) publish();
        if (game.roundOver) controls.finish();
      }

      function advance(point: Point & { timestamp: number }) {
        if (previous && point.x === previous.x && point.y === previous.y) return;
        if (previous) slash(previous, point, point.timestamp - previous.timestamp);
        appendTrail(point);
        previous = point;
      }

      function clearInput() {
        previous = null;
        activePointer = null;
        trail.length = 0;
      }

      return {
        resize(nextWidth, nextHeight) {
          if (nextWidth === field.width && nextHeight === field.height) return;
          aim.x *= nextWidth / field.width;
          aim.y *= nextHeight / field.height;
          game.resize(nextWidth, nextHeight);
          clearInput();
          halves.length = drops.length = stains.length = 0;
        },
        step(dt) {
          game.step(dt);
          const remaining = Math.ceil(TIMED_SECONDS - game.elapsed);
          const nextCombo = game.elapsed < comboUntil ? combo : 0;
          if (misses !== game.misses || (mode === "ninja-timed" && seconds !== remaining) || combo !== nextCombo) {
            misses = game.misses;
            seconds = remaining;
            combo = nextCombo;
            publish();
          }
          for (let i = halves.length - 1; i >= 0; i--) {
            const h = halves[i];
            h.life -= dt;
            if (h.life <= 0) { halves.splice(i, 1); continue; }
            h.vy += field.height * 0.84 * dt;
            h.x += h.vx * dt;
            h.y += h.vy * dt;
            h.angle += h.side * dt * 4.5;
          }
          for (let i = drops.length - 1; i >= 0; i--) {
            const p = drops[i];
            p.life -= dt;
            if (p.life <= 0) { drops.splice(i, 1); continue; }
            p.vy += 330 * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
          }
          for (let i = stains.length - 1; i >= 0; i--) {
            stains[i].life -= dt;
            if (stains[i].life <= 0) stains.splice(i, 1);
          }
          while (trail.length && trail[0].born < game.elapsed - TRAIL_TIME) trail.shift();
          if (game.roundOver) controls.finish();
        },
        pointer(event) {
          if (event.type === "down" && activePointer === null) {
            keyboard = false;
            activePointer = event.id;
            previous = null;
            trail.length = 0;
            game.beginStroke();
          }
          if (activePointer !== event.id) return;
          if (event.type !== "cancel") advance({ x: event.x, y: event.y, timestamp: event.timeMs });
          if (event.type === "up" || event.type === "cancel") {
            previous = null;
            activePointer = null;
          }
        },
        key(key, down) {
          const horizontal = key === "ArrowLeft" || key === "ArrowRight";
          const vertical = key === "ArrowUp" || key === "ArrowDown";
          const cut = key === " " || key === "Enter";
          if (!horizontal && !vertical && !cut) return false;
          if (!down) return true;
          keyboard = true;
          if (horizontal) aim.x = Math.max(0, Math.min(field.width, aim.x + (key === "ArrowLeft" ? -42 : 42)));
          if (vertical) aim.y = Math.max(0, Math.min(field.height, aim.y + (key === "ArrowUp" ? -42 : 42)));
          if (cut && game.elapsed - lastKeyboardCut >= 0.12) {
            lastKeyboardCut = game.elapsed;
            const from = { x: aim.x - 100, y: aim.y + 32 }, to = { x: aim.x + 100, y: aim.y - 32 };
            game.beginStroke();
            trail.length = 0;
            appendTrail(from);
            appendTrail(to);
            slash(from, to, 30);
          }
          return true;
        },
        paused: clearInput,
        draw(ctx, alpha) {
          ctx.fillStyle = INK;
          ctx.fillRect(0, 0, field.width, field.height);
          ctx.strokeStyle = "#2a2723";
          ctx.lineWidth = 1;
          ctx.strokeRect(9, 9, field.width - 18, field.height - 18);
          ctx.save();
          for (const s of stains) {
            ctx.globalAlpha = s.life * 0.14;
            ctx.fillStyle = s.color;
            ctx.beginPath();
            ctx.ellipse(s.x, s.y, s.radius * 1.55, s.radius * 0.75, -0.65, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
          for (const target of game.targets) {
            const x = target.prevX + (target.x - target.prevX) * alpha;
            const y = target.prevY + (target.y - target.prevY) * alpha;
            const angle = target.prevAngle + (target.angle - target.prevAngle) * alpha;
            drawTarget(ctx, target, target.bomb ? bomb : assets[target.asset], x, y, angle);
          }
          for (const h of halves) drawTarget(ctx, h.target, assets[h.target.asset], h.x, h.y, h.angle, h);
          ctx.save();
          for (const p of drops) {
            ctx.fillStyle = p.color;
            ctx.globalAlpha = Math.min(1, p.life * 3);
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
          if (keyboard) {
            ctx.strokeStyle = DIM;
            ctx.beginPath();
            ctx.moveTo(aim.x - 12, aim.y);
            ctx.lineTo(aim.x + 12, aim.y);
            ctx.moveTo(aim.x, aim.y - 12);
            ctx.lineTo(aim.x, aim.y + 12);
            ctx.stroke();
          }
          drawBlade(ctx, trail, game.elapsed, TRAIL_TIME);
        },
      };
    },
  };
}
