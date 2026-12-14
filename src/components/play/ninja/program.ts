import type { GameProgram } from "../runtime";
import { BONE, DIM, EMBER, POWERUPS, drawBlade, drawCuttingFloor, drawTarget, type BladeSample } from "./draw";
import { createNinjaSimulation, roundSeconds, type Cut, type NinjaStats, type Point, type Target } from "./simulation";
import { BLADE, EFFECTS, MODES, PRESENTATION, SCORING, WAVES, bladeDevice, bladeThreshold, type BladeDevice } from "./tuning";
import type { Special } from "./waves";
import type { NinjaMode } from "@/lib/play/catalog";
import { SCORE_RULES } from "@/lib/play/scoring";

type PowerupHud = { kind: Special; seconds: number; progress: number };
export type NinjaHud = { misses: number; seconds: number; combo: number; powerups: PowerupHud[] };
type Half = { target: Target; x: number; y: number; vx: number; vy: number; angle: number; offset: number; side: -1 | 1; life: number };
type Stain = Point & { radius: number; life: number; color: string };

export function makeNinjaProgram(
  mode: NinjaMode, width: number, height: number,
  showHud: (hud: NinjaHud) => void, reportStats: (stats: NinjaStats) => void,
): GameProgram {
  const duration = roundSeconds(mode);
  return {
    width, height, assetPixels: 128, maxDurationMs: duration === null ? SCORE_RULES[mode].maxMs : duration * 1000,
    create(assets, controls, set, random) {
      const fruitCount = set.slots.length;
      const bomb = set.extras.bomb ? assets.find(({ id }) => id === set.extras.bomb.id) : undefined;
      const field = { width, height };
      const game = createNinjaSimulation(mode, field, fruitCount, random);
      const trail: BladeSample[] = [];
      const halves: Half[] = [];
      const stains: Stain[] = [];
      let activePointer: number | null = null;
      let previous: (Point & { timestamp: number }) | null = null;
      let seconds = duration ?? 0, combo = 0, misses = 0;
      let powerups: PowerupHud[] = [];
      let comboUntil = 0;
      let lastKeyboardCut = -1;
      const aim = { x: width / 2, y: height * 0.55 };
      let keyboard = false;
      const warned = new WeakSet<Target>();
      const arcade = mode === "ninja-arcade" || mode === "ninja-daily";

      function publish() { showHud({ misses, seconds, combo, powerups }); }
      reportStats(game.stats);
      publish();

      function appendTrail(point: Point, strength = 1, color?: string) {
        if (controls.reducedMotion && trail.length > 1) trail.shift();
        trail.push({ x: point.x, y: point.y, born: performance.now() / 1000, strength, color });
        if (trail.length > BLADE.trailSamples) trail.shift();
      }

      function showCuts(cuts: Cut[]) {
        let color: string | undefined;
        for (const { target, direction, normal, points, critical, split, regained } of cuts) {
          if (target.bomb) {
            color = EMBER;
            if (mode === "ninja-classic") {
              controls.juice.flash(PRESENTATION.bombFlashMs, target.x, target.y);
              controls.juice.slowMo(PRESENTATION.bombSlowScale, PRESENTATION.bombSlowMs);
            } else controls.juice.flash(PRESENTATION.timedBombFlashMs);
            controls.juice.shake(PRESENTATION.bombShake, PRESENTATION.bombShakeMs);
            controls.juice.vibrate([25, 35, 45]);
            controls.sound({ noise: true, decay: 0.2, gain: 1.2 });
            if (points) controls.juice.floatText(target.x, target.y, String(points));
            continue;
          }
          color = target.special ? POWERUPS[target.special].color : assets[target.asset]?.color ?? BONE;
          controls.sound({ pitch: controls.note() * (critical ? 2 : 1), decay: 0.11, wave: "triangle" });
          controls.sound({ noise: true, decay: 0.055, gain: 0.24 });
          controls.juice.vibrate(critical ? 18 : 8);
          if (critical) controls.juice.hitStop(BLADE.hitStopMs);
          if (points) controls.juice.floatText(target.x, target.y, critical ? `暴击 +${BLADE.criticalBonus}` : `+${points}`,
            critical ? "banner" : "score");
          if (regained) controls.juice.floatText(target.x, target.y - 38, "+1 机会", "banner");
          controls.juice.burst(target.x, target.y, color, critical ? 14 : 7, 240);
          if (controls.reducedMotion || !split) continue;
          for (const side of [-1, 1] as const) {
            halves.push({
              target, side, offset: direction - target.angle,
              x: target.x + normal.x * side * 3, y: target.y + normal.y * side * 3,
              vx: target.vx + normal.x * side * PRESENTATION.halfSpeed,
              vy: target.vy + normal.y * side * PRESENTATION.halfSpeed,
              angle: target.angle, life: PRESENTATION.halfSeconds,
            });
          }
          if (halves.length > 48) halves.splice(0, halves.length - 48);
          stains.push({ x: target.x, y: target.y, color, radius: target.radius * 0.38, life: PRESENTATION.stainSeconds });
          if (stains.length > 24) stains.shift();
        }
        if (game.combo > combo || (game.combo === SCORING.comboStart && comboUntil < game.elapsed)) {
          const last = cuts.findLast(({ target, points }) => !target.bomb && points > 0);
          if (last) {
            const extra = SCORING.comboBonus + Math.max(0, game.combo - SCORING.comboStart) * SCORING.comboExtra;
            controls.juice.floatText(last.target.x, last.target.y - 44, `连切 ×${game.combo} +${extra}`, "banner");
            if (game.combo >= PRESENTATION.comboShakeThreshold) controls.juice.shake(PRESENTATION.comboShake, PRESENTATION.comboShakeMs);
          }
          combo = game.combo;
          comboUntil = game.elapsed + PRESENTATION.comboSeconds;
          publish();
        }
        if (cuts.length) controls.setScore(game.score);
        return color;
      }

      function advance(point: Point & { timestamp: number }, device: BladeDevice) {
        if (previous && point.x === previous.x && point.y === previous.y) {
          previous = point;
          return;
        }
        const assist = controls.settings.assist;
        let strength = 1, color: string | undefined;
        if (previous) {
          const duration = Math.max(1, point.timestamp - previous.timestamp);
          const speed = Math.hypot(point.x - previous.x, point.y - previous.y) * 1000 / duration;
          strength = Math.min(1, speed / (bladeThreshold(device, assist) * 2));
          color = showCuts(game.slash(previous, point, duration, { device, assist, timeMs: point.timestamp }));
        }
        appendTrail(point, strength, color);
        previous = point;
      }

      function clearInput() {
        showCuts(game.endStroke());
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
          halves.length = stains.length = 0;
        },
        step(dt) {
          showCuts(game.step(dt));
          for (const target of game.targets) {
            if (!target.bomb || target.y - target.radius > field.height || warned.has(target)) continue;
            warned.add(target);
            controls.sound({ noise: true, gain: 0.13, attack: 0.03, decay: 0.24 });
          }
          const remaining = duration === null ? 0 : Math.max(0, Math.ceil(duration - game.elapsed - 1e-7));
          const nextCombo = game.elapsed < comboUntil ? combo : 0;
          const steps = PRESENTATION.powerupProgressSteps;
          const nextPowerups = game.powerups.map(({ kind, remaining }) => ({
            kind, seconds: Math.ceil(remaining - 1e-7), progress: Math.ceil(remaining / EFFECTS[kind].seconds * steps - 1e-7) / steps,
          }));
          const powerChanged = powerups.length !== nextPowerups.length ||
            nextPowerups.some(({ kind, seconds, progress }, i) =>
              powerups[i].kind !== kind || powerups[i].seconds !== seconds || powerups[i].progress !== progress);
          if (misses !== game.misses || seconds !== remaining || combo !== nextCombo || powerChanged) {
            misses = game.misses;
            seconds = remaining;
            combo = nextCombo;
            powerups = nextPowerups;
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
          for (let i = stains.length - 1; i >= 0; i--) {
            stains[i].life -= dt;
            if (stains[i].life <= 0) stains.splice(i, 1);
          }
          const cutoff = performance.now() / 1000 - BLADE.trailSeconds;
          while (trail.length > 1 && trail[1].born < cutoff) trail.shift();
          if (game.roundOver) controls.finish();
        },
        pointer(event) {
          const device = bladeDevice(event.pointerType);
          if (event.type === "down" && activePointer === null) {
            keyboard = false;
            activePointer = event.id;
            previous = null;
            trail.length = 0;
            showCuts(game.beginStroke());
          }
          const hover = activePointer === null && event.type === "move" && device === "mouse" && controls.settings.hoverCut;
          if (!hover && activePointer !== event.id) return;
          if (hover) keyboard = false;
          if (hover && (!previous || event.timeMs - previous.timestamp > BLADE.hoverIdleMs)) {
            showCuts(game.beginStroke());
            previous = null;
            trail.length = 0;
          }
          if (event.type !== "cancel") advance({ x: event.x, y: event.y, timestamp: event.timeMs }, device);
          if (event.type === "up" || event.type === "cancel") {
            showCuts(game.endStroke());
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
          if (horizontal) aim.x = Math.max(0, Math.min(field.width, aim.x + (key === "ArrowLeft" ? -1 : 1) * PRESENTATION.aimStep));
          if (vertical) aim.y = Math.max(0, Math.min(field.height, aim.y + (key === "ArrowUp" ? -1 : 1) * PRESENTATION.aimStep));
          if (cut && game.elapsed - lastKeyboardCut >= PRESENTATION.keyboardCooldown) {
            lastKeyboardCut = game.elapsed;
            const from = { x: aim.x - 100, y: aim.y + 32 }, to = { x: aim.x + 100, y: aim.y - 32 };
            showCuts(game.beginStroke());
            trail.length = 0;
            appendTrail(from);
            const color = showCuts(game.slash(from, to, 30));
            appendTrail(to, 1, color);
            showCuts(game.endStroke());
            previous = null;
          }
          return true;
        },
        paused: clearInput,
        draw(ctx, alpha) {
          drawCuttingFloor(ctx, field.width, field.height);
          ctx.strokeStyle = "#71414b";
          ctx.lineWidth = 1;
          ctx.strokeRect(9, 9, field.width - 18, field.height - 18);
          if (arcade && game.elapsed >= MODES.arcadeSeconds - WAVES.finaleSeconds) {
            ctx.save();
            ctx.strokeStyle = EMBER;
            ctx.lineWidth = 5;
            ctx.globalAlpha = controls.reducedMotion ? 0.65 : 0.55 + 0.35 * Math.sin(game.elapsed * 8);
            ctx.strokeRect(5, 5, field.width - 10, field.height - 10);
            ctx.restore();
          }
          ctx.save();
          for (const s of stains) {
            ctx.globalAlpha = s.life * 0.14;
            ctx.fillStyle = s.color;
            ctx.beginPath();
            ctx.ellipse(s.x, s.y, s.radius * 1.55, s.radius * 0.75, -0.65, 0, Math.PI * 2);
            ctx.fill();
            for (let i = 0; i < 6; i++) {
              const angle = i * 2.4;
              const distance = s.radius * (1.65 + i * .16);
              ctx.beginPath();
              ctx.ellipse(s.x + Math.cos(angle) * distance, s.y + Math.sin(angle) * distance,
                s.radius * .15, s.radius * .08, angle, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.restore();
          for (const target of game.targets) {
            const x = target.prevX + (target.x - target.prevX) * alpha;
            const y = target.prevY + (target.y - target.prevY) * alpha;
            const angle = target.prevAngle + (target.angle - target.prevAngle) * alpha;
            const light = controls.reducedMotion ? 1 : 0.64 + 0.36 * Math.sin(game.elapsed * 13);
            drawTarget(ctx, target, target.bomb ? bomb : assets[target.asset], x, y, angle, undefined, light);
          }
          for (const h of halves) drawTarget(ctx, h.target, assets[h.target.asset], h.x, h.y, h.angle, h);
          ctx.save();
          ctx.strokeStyle = EMBER;
          ctx.lineWidth = 4;
          for (const { x, y, until } of game.missMarks) {
            ctx.globalAlpha = controls.reducedMotion ? 1 : Math.min(1, (until - game.elapsed) / SCORING.missMarkSeconds * 2);
            ctx.beginPath();
            ctx.moveTo(x - 10, y - 10);
            ctx.lineTo(x + 10, y + 10);
            ctx.moveTo(x + 10, y - 10);
            ctx.lineTo(x - 10, y + 10);
            ctx.stroke();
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
          drawBlade(ctx, trail, performance.now() / 1000, controls.settings.trail);
        },
      };
    },
  };
}
