import type { GameAsset } from "../assets";
import type { Point, Target } from "./simulation";

export const BONE = "#f2ede4";
export const INK = "#0b0a09";
export const DIM = "#a9a29a";
const INK_2 = "#141210";

export function drawTarget(
  ctx: CanvasRenderingContext2D, target: Target, asset: GameAsset | undefined,
  x: number, y: number, angle: number, slice?: { offset: number; side: -1 | 1 },
) {
  const r = target.radius;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  if (slice) {
    const start = slice.offset + (slice.side === 1 ? 0 : Math.PI);
    ctx.arc(0, 0, r, start, start + Math.PI);
    ctx.closePath();
  } else {
    ctx.arc(0, 0, r, 0, Math.PI * 2);
  }
  ctx.save();
  ctx.clip();
  ctx.fillStyle = target.bomb ? INK : INK_2;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  if (asset) ctx.drawImage(asset.bitmap, -r, -r, r * 2, r * 2);
  ctx.restore();
  ctx.strokeStyle = target.bomb ? INK : BONE;
  ctx.lineWidth = target.bomb ? 10 : 1.5;
  ctx.stroke();
  if (target.bomb) {
    ctx.strokeStyle = DIM;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(r * 0.3, -r * 0.92);
    ctx.quadraticCurveTo(r * 0.46, -r * 1.48, r * 0.78, -r * 1.2);
    ctx.strokeStyle = BONE;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(r * 0.78, -r * 1.2, 5, 0, Math.PI * 2);
    ctx.fillStyle = "#c8452f";
    ctx.fill();
  }
  ctx.restore();
}

export function drawBlade(ctx: CanvasRenderingContext2D, trail: (Point & { born: number })[], time: number, lifetime: number) {
  ctx.save();
  ctx.strokeStyle = BONE;
  ctx.lineCap = "round";
  for (let i = 1; i < trail.length; i++) {
    const from = trail[i - 1], to = trail[i];
    const opacity = Math.max(0, 1 - (time - to.born) / lifetime);
    ctx.globalAlpha = opacity;
    ctx.lineWidth = 2 + 8 * opacity * i / trail.length;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  }
  ctx.restore();
}
