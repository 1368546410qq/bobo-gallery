import { SCORE_RULES } from "@/lib/play/scoring";
import type { GamePointer, GameProgram } from "../runtime";
import type { Course } from "./course";
import { drawRunner, type Dust, type RunnerForm } from "./draw";
import { createRunner, GROUND, RUNNER_HEIGHT, RUNNER_WIDTH, type RunnerSummary } from "./simulation";

export type RunnerHud = Pick<RunnerSummary, "distance" | "coins"> & ReturnType<typeof createRunner>["powers"];
export const INITIAL_HUD: RunnerHud = { distance: 0, coins: 0, magnet: 0, boost: 0, guard: 0, shield: false };

export function makeRunnerProgram(course: Course, form: RunnerForm,
  onHud: (hud: RunnerHud) => void, onFinish: (summary: RunnerSummary) => void): GameProgram {
  const maxDurationMs = SCORE_RULES["runner-endless"].maxMs;
  return {
    width: RUNNER_WIDTH, height: RUNNER_HEIGHT, assetPixels: 96,
    create([avatar, ...coins], { setScore, finish, sound, reducedMotion }) {
      const game = createRunner(course);
      const dust: Dust[] = [];
      let width = RUNNER_WIDTH, height = RUNNER_HEIGHT;
      let landPulse = 0, untilHud = 0, lastCoins = 0;
      let pointer: GamePointer | null = null;
      const keys = new Set<string>();
      onHud(INITIAL_HUD);
      return {
        resize(w, h) { width = w; height = h; },
        step(dt) {
          const landed = game.step(dt);
          landPulse = Math.max(0, landPulse - dt);
          for (let i = dust.length - 1; i >= 0; i--) {
            const bit = dust[i];
            bit.life -= dt;
            if (bit.life <= 0) dust.splice(i, 1);
            else { bit.x -= bit.drift * dt; bit.y -= 14 * dt; }
          }
          if (landed && !reducedMotion) {
            landPulse = 0.24;
            for (let i = 0; i < 5; i++) dust.push({
              x: game.player.x - 5 - i * 4, y: GROUND - game.player.altitude - 5 - i * 2,
              drift: 30 + i * 18, life: 0.25 + i * 0.04,
            });
          }
          const summary = game.summary();
          if (summary.coins !== lastCoins) { sound(690); lastCoins = summary.coins; }
          const done = game.finished || (course === "endless" && Math.round(game.elapsed * 1000) >= maxDurationMs);
          untilHud -= dt;
          if (done || untilHud <= 0) {
            setScore(summary.score);
            onHud({ distance: summary.distance, coins: summary.coins, ...game.powers });
            untilHud = 0.12;
          }
          if (done) {
            sound(summary.cleared ? 510 : 165);
            onFinish(summary);
            finish();
          }
        },
        draw(ctx, alpha) {
          drawRunner(ctx, game, course, form, avatar, coins, width, height, game.finished ? 1 : alpha, dust, landPulse, reducedMotion);
        },
        key(key, down) {
          const action = key === "ArrowUp" || key === " " ? "jump" : key === "ArrowDown" ? "slide" : null;
          if (!action) return false;
          if (!down) keys.delete(key);
          else if (!keys.has(key)) { keys.add(key); game.action(action); }
          return true;
        },
        pointer(event) {
          if (event.type === "down") { pointer ??= event; return; }
          if (pointer?.id !== event.id) return;
          if (event.type === "up") {
            const dy = event.y - pointer.y;
            const dx = event.x - pointer.x;
            if (Math.abs(dy) >= 28 && Math.abs(dy) > Math.abs(dx)) game.action(dy < 0 ? "jump" : "slide");
            else if (Math.hypot(dx, dy) < 28) game.action(pointer.x < width / 2 ? "jump" : "slide");
          }
          if (event.type !== "move") pointer = null;
        },
        paused() {
          pointer = null;
          keys.clear();
          game.clearInput();
        },
      };
    },
  };
}
