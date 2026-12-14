import type { GameProgram } from "./runtime";

/** Opt-in smoke-test fixture: place a still-image stamp. No production game rules. */
export const testProgram: GameProgram = {
  width: 480, height: 320, assetPixels: 128, maxDurationMs: 300_000,
  create(assets, controls) {
    const stamps: { x: number; y: number; index: number }[] = [];
    let ticks = 0;
    let last = 0;
    function add(x: number, y: number) {
      if (ticks - last < 15 || stamps.length >= 20) return;
      last = ticks;
      stamps.push({ x, y, index: stamps.length % assets.length });
      controls.setScore(stamps.length * 5);
      controls.sound(320 + 35 * (stamps.length % 5));
      controls.juice.shake(4, 230);
      controls.juice.hitStop(80);
      controls.juice.vibrate(15);
      controls.juice.burst(x, y, assets[stamps.at(-1)!.index].color, 16, 100);
      controls.juice.floatText(x, y - 24, "+5");
    }
    return {
      step() { ticks++; },
      pointer(event) { if (event.type === "down") add(event.x, event.y); },
      key(key, down) {
        if (key !== " " && key !== "Enter") return false;
        if (down) add(70 + (stamps.length % 5) * 82, 90 + Math.floor(stamps.length / 5) * 56);
        return true;
      },
      draw(ctx) {
        ctx.fillStyle = "#151311";
        ctx.fillRect(0, 0, 480, 320);
        for (const { x, y, index } of stamps) {
          const { bitmap, color } = assets[index];
          ctx.drawImage(bitmap, x - 32, y - 32, 64, 64);
          ctx.strokeStyle = color;
          ctx.beginPath();
          ctx.arc(x, y, 32, 0, 2 * Math.PI);
          ctx.stroke();
        }
      },
    };
  },
};
