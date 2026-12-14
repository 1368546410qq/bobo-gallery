import type { GameAsset } from "../assets";
import type { Point, Target } from "./simulation";
import type { PlaySettings } from "../settings";
import { BLADE } from "./tuning";
import type { Special } from "./waves";

export const BONE = "#f2ede4";
export const INK = "#0b0a09";
export const DIM = "#a9a29a";
const INK_2 = "#141210";
export const EMBER = "#ef775b";
export type BladeSample = Point & { born: number; strength: number; color?: string };
export const POWERUPS: Record<Special, { label: string; symbol: string; color: string }> = {
  pomegranate: { label: "石榴连切", symbol: "✺", color: "#f389aa" },
  freeze: { label: "冰冻", symbol: "❄", color: "#9edaf2" },
  frenzy: { label: "狂潮", symbol: "»", color: "#ffd47d" },
  double: { label: "双倍", symbol: "×2", color: EMBER },
};

export function drawCuttingFloor(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const light = ctx.createRadialGradient(width * .5, height * .38, 0, width * .5, height * .48, Math.max(width, height) * .75);
  light.addColorStop(0, "#332026");
  light.addColorStop(.52, "#21161b");
  light.addColorStop(1, "#0e0c10");
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, width, height);
  ctx.beginPath();
  for (let y = 56; y < height; y += 56) { ctx.moveTo(10, y); ctx.lineTo(width - 10, y); }
  ctx.strokeStyle = "#f2bdba12";
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function drawTarget(
  ctx: CanvasRenderingContext2D, target: Target, asset: GameAsset | undefined,
  x: number, y: number, angle: number, slice?: { offset: number; side: -1 | 1 }, light = 1,
) {
  const r = target.radius;
  ctx.save();
  ctx.translate(x, y);
  if (target.special && !slice) {
    const { color, symbol } = POWERUPS[target.special];
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = "bold 24px monospace";
    ctx.textAlign = "center";
    ctx.fillText(symbol, 0, -r - 13);
    if (target.slices) ctx.fillText(String(target.slices), 0, r + 26);
  }
  if (target.bomb) {
    ctx.beginPath();
    ctx.arc(0, 0, r + 7, 0, Math.PI * 2);
    ctx.strokeStyle = EMBER;
    ctx.globalAlpha = light * 0.65;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = EMBER;
    ctx.font = "bold 25px monospace";
    ctx.textAlign = "center";
    ctx.fillText("!", 0, -r - 14);
  }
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
  ctx.strokeStyle = target.bomb ? INK : target.special ? POWERUPS[target.special].color : BONE;
  ctx.lineWidth = target.bomb ? 10 : 1.5;
  ctx.stroke();
  if (target.bomb) {
    ctx.strokeStyle = EMBER;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(r * 0.3, -r * 0.92);
    ctx.quadraticCurveTo(r * 0.46, -r * 1.48, r * 0.78, -r * 1.2);
    ctx.strokeStyle = BONE;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(r * 0.78, -r * 1.2, 4 + 3 * light, 0, Math.PI * 2);
    ctx.fillStyle = EMBER;
    ctx.fill();
  }
  ctx.restore();
}

const TRAIL_COLORS = { "": BONE, red: EMBER, gold: "#ffda8b", stars: "#bcb6ff" };

export function drawBlade(ctx: CanvasRenderingContext2D, trail: BladeSample[], time: number, style: PlaySettings["trail"]) {
  ctx.save();
  ctx.lineCap = "round";
  for (let i = 1; i < trail.length; i++) {
    const from = trail[i - 1], to = trail[i];
    const before = trail[i - 2] ?? from, after = trail[i + 1] ?? to;
    const opacity = Math.max(0, 1 - (time - to.born) / BLADE.trailSeconds);
    ctx.globalAlpha = opacity * (0.18 + 0.82 * to.strength);
    ctx.strokeStyle = to.color ?? TRAIL_COLORS[style];
    ctx.lineWidth = 1 + (BLADE.trailWidth - 1) * opacity * to.strength;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.bezierCurveTo(
      from.x + (to.x - before.x) / 6, from.y + (to.y - before.y) / 6,
      to.x - (after.x - from.x) / 6, to.y - (after.y - from.y) / 6,
      to.x, to.y,
    );
    ctx.stroke();
    if (to.strength > .5) {
      ctx.lineWidth *= .3;
      ctx.strokeStyle = "#fff8f0";
      ctx.stroke();
    }
    if (style === "stars" && i % 3 === 0) {
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fillRect(to.x - 2, to.y - 2, 4, 4);
    }
  }
  ctx.restore();
}
