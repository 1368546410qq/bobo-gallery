import { expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../settings";
import type { GameControls, GamePointer } from "../runtime";
import { makeRunnerProgram } from "./program";
import { MOTION } from "./tuning";

function setup(leftHand = false) {
  const onFinish = vi.fn();
  const finish = vi.fn();
  const hitStop = vi.fn(), vibrate = vi.fn();
  const controls: GameControls = {
    setScore: vi.fn(), sound: vi.fn(), note: () => 440, finish,
    settings: { ...DEFAULT_SETTINGS, leftHand }, reducedMotion: false,
    juice: { hitStop, vibrate, shake: vi.fn(), burst: vi.fn(), flash: vi.fn(), floatText: vi.fn(), slowMo: vi.fn() },
  };
  const game = makeRunnerProgram(1, "run", vi.fn(), onFinish)
    .create([], controls, { game: "runner", slots: [], extras: {} }, () => 0);
  return {
    ...game, onFinish, finish, hitStop, vibrate,
    advance(ticks: number) { for (let i = 0; i < ticks; i++) game.step(1 / 60); },
    touch(type: GamePointer["type"], x: number, y: number) {
      game.pointer?.({ type, x, y, id: 1, pointerType: "touch", timeMs: 0 });
    },
  };
}

it("uses the configured impact effects and only reports a terminal collision once", () => {
  const game = setup();
  game.advance(100);
  expect(game.hitStop).toHaveBeenCalledExactlyOnceWith(MOTION.hitStopMs);
  expect(game.vibrate).toHaveBeenCalledExactlyOnceWith(MOTION.impactVibrationMs);
  expect(game.onFinish).toHaveBeenCalledTimes(1);
  expect(game.finish).toHaveBeenCalledTimes(1);
});

it("accepts W and S and makes the left side the slide side when enabled", () => {
  const keyboard = setup();
  expect(keyboard.key?.("W", true)).toBe(true);
  expect(keyboard.key?.("W", false)).toBe(true);
  keyboard.advance(45);
  expect(keyboard.key?.("s", true)).toBe(true);
  keyboard.advance(33);
  expect(keyboard.hitStop).not.toHaveBeenCalled();

  const touch = setup(true);
  touch.resize?.(640, 400);
  touch.advance(43);
  touch.touch("down", 260, 240);
  touch.advance(30);
  touch.touch("up", 260, 240);
  touch.advance(5);
  expect(touch.hitStop).not.toHaveBeenCalled();
});

it("handles a swipe on the jump side at move time", () => {
  const game = setup();
  game.advance(45);
  game.touch("down", 160, 140);
  game.touch("move", 160, 175);
  game.advance(32);
  game.touch("up", 160, 175);
  expect(game.hitStop).not.toHaveBeenCalled();
});
