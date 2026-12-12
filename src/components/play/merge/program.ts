import type { GameAsset } from "../assets";
import type { GameProgram } from "../runtime";
import { SCORE_RULES } from "@/lib/play/scoring";
import { createMergePhysics, HEIGHT, WARNING_Y, WIDTH } from "./physics";

export type MergeHud = { next: number; highest: number; warning: boolean };

const INK_2 = "#141210";
const HAIR = "#2a2723";
const BONE = "#f2ede4";
const VERMILION = "#c8452f";

type Particle = { x: number; y: number; vx: number; vy: number; life: number; color: string };
const blend = (a: number, b: number, t: number) => a + (b - a) * t;

function drawBall(ctx: CanvasRenderingContext2D, asset: GameAsset, x: number, y: number, radius: number, angle = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.drawImage(asset.bitmap, -radius, -radius, radius * 2, radius * 2);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.lineWidth = 1;
  ctx.strokeStyle = BONE;
  ctx.stroke();
  ctx.restore();
}

export function makeMergeProgram(showHud: (hud: MergeHud) => void): GameProgram {
  return {
    width: WIDTH, height: HEIGHT, assetPixels: 300, maxDurationMs: SCORE_RULES.merge.maxMs,
    create(assets, controls) {
      const game = createMergePhysics(assets.length);
      const particles: Particle[] = [];
      let score = 0, highest = -1, messageUntil = 0, warning = false;
      let pointer: number | null = null;
      const syncHud = () => showHud({ next: game.next, highest, warning });
      syncHud();

      function drop() {
        if (game.drop()) syncHud();
      }

      return {
        step(seconds) {
          const merges = game.step(seconds);
          let pitch = 0;
          const oldHighest = highest;
          for (const merge of merges) {
            score = Math.min(SCORE_RULES.merge.maxScore, score + merge.points);
            highest = Math.max(highest, merge.level);
            if (merge.largest) messageUntil = game.time + 1.5;
            pitch = Math.max(pitch, merge.largest ? 820 : 420 + merge.level * 34);
            if (controls.reducedMotion) continue;
            for (let i = 0; i < 8 && particles.length < 96; i++) {
              const direction = Math.random() * Math.PI * 2;
              const speed = 40 + Math.random() * 120;
              particles.push({
                x: merge.x, y: merge.y, vx: Math.cos(direction) * speed, vy: Math.sin(direction) * speed,
                life: 0.42, color: assets[merge.level].color,
              });
            }
          }
          if (merges.length) {
            controls.setScore(score);
            controls.sound(pitch);
          }
          if (warning !== game.danger || oldHighest !== highest) {
            warning = game.danger;
            syncHud();
          }
          for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.life -= seconds;
            if (p.life <= 0) { particles.splice(i, 1); continue; }
            p.vy += seconds * 160;
            p.x += p.vx * seconds;
            p.y += p.vy * seconds;
          }
          if (game.failed) controls.finish();
        },
        pointer(event) {
          if (event.type === "down" && pointer === null) pointer = event.id;
          if (event.type === "cancel") {
            if (pointer === event.id) pointer = null;
            return;
          }
          if (pointer !== event.id && (pointer !== null || event.pointerType !== "mouse" || event.type !== "move")) return;
          game.aimAt(event.x);
          if (event.type === "up" && pointer === event.id) {
            pointer = null;
            drop();
          }
        },
        key(key, down) {
          if (key === "ArrowLeft" || key === "ArrowRight") {
            if (down) game.nudge(key === "ArrowLeft" ? -12 : 12);
            return true;
          }
          if (key === " " || key === "Enter") {
            if (down) drop();
            return true;
          }
          return false;
        },
        paused() { pointer = null; },
        draw(ctx, alpha) {
          ctx.fillStyle = INK_2;
          ctx.fillRect(0, 0, WIDTH, HEIGHT);
          ctx.strokeStyle = HAIR;
          ctx.lineWidth = 2;
          ctx.strokeRect(1, WARNING_Y, WIDTH - 2, HEIGHT - WARNING_Y - 1);
          ctx.save();
          ctx.strokeStyle = warning ? VERMILION : "#716b65";
          ctx.globalAlpha = warning && !controls.reducedMotion ? 0.65 + 0.35 * Math.cos(game.time * Math.PI * 4) : 1;
          ctx.setLineDash([6, 6]);
          ctx.beginPath();
          ctx.moveTo(0, WARNING_Y);
          ctx.lineTo(WIDTH, WARNING_Y);
          ctx.stroke();
          ctx.restore();

          if (game.ready) {
            const { x, y } = game.guide();
            const radius = game.radii[game.current];
            ctx.save();
            ctx.strokeStyle = HAIR;
            ctx.beginPath();
            ctx.moveTo(x, Math.max(0, y + radius));
            ctx.lineTo(x, HEIGHT);
            ctx.stroke();
            ctx.globalAlpha = 0.66;
            drawBall(ctx, assets[game.current], x, Math.max(10 - radius, y), radius);
            ctx.restore();
          }

          for (const { body, previous, level, droppedAt, bornAt } of game.balls.values()) {
            const age = Math.min(1, Math.max(0, (game.time - bornAt) / 0.2));
            const pop = controls.reducedMotion || droppedAt !== null ? 1 : 0.76 + 0.24 * (1 - (1 - age) ** 3);
            drawBall(ctx, assets[level], blend(previous.x, body.position.x, alpha), blend(previous.y, body.position.y, alpha),
              game.radii[level] * pop, blend(previous.angle, body.angle, alpha));
          }

          ctx.save();
          for (const p of particles) {
            ctx.fillStyle = p.color;
            ctx.globalAlpha = p.life / 0.42;
            ctx.fillRect(p.x, p.y, 3, 3);
          }
          ctx.restore();
          if (game.time < messageUntil) {
            ctx.fillStyle = "#0b0a09";
            ctx.fillRect(86, 282, 228, 76);
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillStyle = BONE;
            ctx.font = "32px serif";
            ctx.fillText("大波波！", WIDTH / 2, HEIGHT / 2);
          }
        },
        dispose() { game.dispose(); },
      };
    },
  };
}
