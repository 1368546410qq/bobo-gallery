import { SCORE_RULES } from "@/lib/play/scoring";
import type { GamePointer, GameProgram } from "../runtime";
import type { Course } from "./course";
import { drawRunner, type Dust, type RunnerForm } from "./draw";
import { createRunner, GROUND, RUNNER_HEIGHT, RUNNER_WIDTH, type RunnerSummary } from "./simulation";
import { MOTION, REWARDS, ROUTE } from "./tuning";

const keyAction = (key: string) => {
  key = key.toLowerCase();
  if (["arrowup", " ", "w"].includes(key)) return "jump";
  if (["arrowdown", "s"].includes(key)) return "slide";
  return null;
};

export type RunnerHud = Pick<RunnerSummary, "distance" | "coins"> & ReturnType<typeof createRunner>["powers"];
export const INITIAL_HUD: RunnerHud = {
  distance: 0, coins: 0, magnet: 0, boost: 0, guard: 0, shield: false, energy: 0, combo: 0, comboTier: 1, letters: "", balance: 0,
};
export type RunnerContinuation = { checkpoint?: () => void; revive?: () => void };

export function makeRunnerProgram(course: Course, form: RunnerForm,
  onHud: (hud: RunnerHud) => void, onFinish: (summary: RunnerSummary, continuation: RunnerContinuation) => void,
  options: { daily?: boolean; recordDistance?: number } = {}): GameProgram {
  const maxDurationMs = SCORE_RULES[options.daily ? "runner-daily" : "runner-endless"].maxMs;
  return {
    width: RUNNER_WIDTH, height: RUNNER_HEIGHT, assetPixels: 96,
    maxDurationMs: course === "endless" ? maxDurationMs : undefined,
    create([avatar, ...extras], controls, set, random) {
      const { setScore, finish, sound, note, juice, reducedMotion } = controls;
      const coins = [1, 2, 3].flatMap((index) => {
        const asset = extras.find(({ id }) => id === set.extras[`coin${index}`]?.id);
        return asset ? [asset] : [];
      });
      const partner = options.daily ? undefined : extras.find(({ id }) => id === set.extras.partner?.id);
      const game = createRunner(course, random, { daily: options.daily, partner: !!partner });
      const recordDistance = options.recordDistance ?? 0;
      const coarsePointer = globalThis.matchMedia?.("(pointer: coarse)").matches ?? false;
      const dust: Dust[] = [];
      let width = RUNNER_WIDTH, height = RUNNER_HEIGHT;
      let landPulse = 0, untilHud = 0, lastCoins = 0, impact = 0;
      let gate = 0;
      let flip = 0, lastJumps = 0, recordPassed = false, touchHints = false;
      let reported = false;
      let lastTap: { timeMs: number; action: string } | null = null;
      let pointer: { start: GamePointer; action: "jump" | "slide" | null; age: number } | null = null;
      const keys = new Set<string>();
      const tapAction = (event: GamePointer) => (event.x < width / 2) !== controls.settings.leftHand ? "jump" : "slide";
      const boostFx = () => {
        juice.floatText(width / 2, 110, "冲刺", "banner");
        juice.shake(3, 180);
        sound({ pitch: 360, slideTo: 680, wave: "triangle" });
      };
      const manualBoost = () => {
        if (!game.activateBoost()) return false;
        boostFx();
        return true;
      };
      const restore = (apply: () => void) => () => {
        apply();
        const summary = game.summary();
        lastCoins = summary.coins;
        setScore(summary.score);
        onHud({ distance: summary.distance, coins: lastCoins, ...game.powers });
        keys.clear();
        pointer = lastTap = null;
        dust.length = 0;
        reported = false;
      };
      onHud(INITIAL_HUD);
      return {
        resize(w, h) { width = w; height = h; },
        step(dt) {
          if (reported) return;
          if (pointer && !pointer.action) {
            pointer.age += dt * 1000;
            const action = tapAction(pointer.start);
            const delay = action === "jump" ? MOTION.touchJumpDecisionMs : MOTION.holdMs;
            if (pointer.age >= delay) {
              pointer.action = action;
              game.action(action, true);
            }
          }
          impact = Math.max(0, impact - dt);
          const fallSpeed = -game.player.vy;
          const landed = game.step(dt);
          flip = Math.max(0, flip - dt);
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
          const fxX = Math.min(180, width * 0.22), fxY = GROUND - game.player.altitude - 25;
          if (game.player.vy > 0 && game.player.jumps > lastJumps) {
            const second = game.player.jumps === 2;
            if (second) flip = MOTION.flipSeconds;
            juice.burst(fxX, fxY + 20, second ? "#ece4d6" : "#776456", second ? 8 : 5, 70);
          }
          lastJumps = game.player.jumps;
          if (landed && fallSpeed >= MOTION.firmLandingSpeed) juice.shake(2, 100);
          if (game.events.boost) boostFx();
          if (game.events.broken) {
            juice.burst(fxX + 24, fxY, "#ec7863", 14, 150);
            sound({ noise: true, decay: 0.12 });
          }
          if (game.events.bobo) {
            juice.floatText(width / 2, 138, `BOBO +${REWARDS.boboPoints}`, "banner");
            juice.burst(fxX, fxY, "#d6ad61", 22, 115);
            sound({ pitch: 590, slideTo: 890 });
          }
          if (game.events.tier) juice.floatText(fxX, fxY - 15, `×${game.events.tier}`);
          if (!game.finished && game.events.nearMiss) {
            juice.floatText(fxX, fxY, `惊险！+${game.events.nearMiss * MOTION.nearMissPoints}`);
            juice.burst(fxX, fxY, "#d6ad61", 5, 70);
            sound({ pitch: 460, slideTo: 740, decay: 0.09 });
          }
          if (game.events.impact && impact === 0) {
            juice.shake(...MOTION.impactShake);
            juice.hitStop(MOTION.hitStopMs);
            juice.vibrate(MOTION.impactVibrationMs);
            juice.flash(MOTION.impactFlashMs, fxX, fxY);
            juice.burst(fxX, fxY, "#ec7863", 14, 150);
            sound({ pitch: 170, slideTo: 90, wave: "triangle", noise: true });
            impact = MOTION.impactSeconds;
          }
          const summary = game.summary();
          if (recordDistance > 0 && summary.distance > recordDistance && !recordPassed) {
            recordPassed = true;
            juice.floatText(fxX, fxY - 40, "新纪录！", "banner");
          }
          if (game.events.checkpoint) {
            juice.floatText(width / 2, 125, "检查点", "banner");
            sound(510);
          }
          if (summary.cleared) {
            if (gate === 0) {
              juice.flash(ROUTE.gateFlashMs, fxX, fxY);
              juice.burst(fxX, fxY, "#d6ad61", 32, 160);
              juice.floatText(width / 2, 122, "通过终点", "banner");
              sound({ pitch: 480, slideTo: 760 });
            }
            gate += dt;
          }
          if (summary.coins !== lastCoins) { sound(note()); lastCoins = summary.coins; }
          const done = (game.finished && impact <= 0 && (!summary.cleared || gate >= ROUTE.gateSeconds)) ||
            (course === "endless" && Math.round(game.elapsed * 1000) >= maxDurationMs);
          untilHud -= dt;
          if (done || untilHud <= 0) {
            setScore(summary.score);
            onHud({ distance: summary.distance, coins: summary.coins, ...game.powers });
            untilHud = 0.12;
          }
          if (done) {
            reported = true;
            sound(summary.cleared ? 510 : 165);
            const timedOut = course === "endless" && Math.round(game.elapsed * 1000) >= maxDurationMs;
            onFinish(summary, {
              checkpoint: game.canContinue ? restore(() => game.continueFromCheckpoint()) : undefined,
              revive: game.canRevive && !timedOut ? restore(() => game.revive()) : undefined,
            });
            finish();
          }
        },
        draw(ctx, alpha) {
          drawRunner(ctx, game, course, form, avatar, coins, width, height, game.finished ? 1 : alpha, dust, landPulse, reducedMotion,
            { partner, trail: controls.settings.trail, recordDistance, flip,
              touchHints: touchHints || coarsePointer, leftHand: controls.settings.leftHand });
        },
        key(key, down) {
          if (key === "Shift") {
            if (!down) keys.delete(key);
            else if (!keys.has(key)) { keys.add(key); manualBoost(); }
            return true;
          }
          const action = keyAction(key);
          if (!action) return false;
          key = key.toLowerCase();
          if (!down) {
            if (keys.delete(key) && ![...keys].some((pressed) => keyAction(pressed) === action) && pointer?.action !== action) game.release(action);
          } else if (!keys.has(key)) { keys.add(key); game.action(action, true); }
          return true;
        },
        pointer(event) {
          if (event.type === "down") {
            if (event.pointerType === "touch") touchHints = true;
            pointer ??= { start: event, action: null, age: 0 };
            return;
          }
          if (pointer?.start.id !== event.id) return;
          const dy = event.y - pointer.start.y;
          const dx = event.x - pointer.start.x;
          if (!pointer.action && event.type !== "cancel" && Math.abs(dy) >= MOTION.swipe && Math.abs(dy) > Math.abs(dx)) {
            const action = dy < 0 ? "jump" : "slide";
            game.action(action, event.type === "move");
            if (event.type === "move") pointer.action = action;
          }
          if (event.type === "move") return;
          if (pointer.action && ![...keys].some((key) => keyAction(key) === pointer?.action)) game.release(pointer.action);
          else if (event.type === "up" && Math.hypot(dx, dy) < MOTION.swipe && !pointer.action) {
            const action = tapAction(pointer.start);
            if (lastTap?.action === action && event.timeMs - lastTap.timeMs <= REWARDS.doubleTapMs && manualBoost()) lastTap = null;
            else {
              game.action(action);
              if (action === "jump") game.release(action);
              lastTap = { action, timeMs: event.timeMs };
            }
          }
          pointer = null;
        },
        paused() {
          pointer = null;
          lastTap = null;
          keys.clear();
          game.clearInput();
        },
      };
    },
  };
}
