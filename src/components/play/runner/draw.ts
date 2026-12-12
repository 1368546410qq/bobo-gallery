import type { GameAsset } from "../assets";
import { CHUNK_LENGTH, stageFor, type Course, type Obstacle, type Power } from "./course";
import { GROUND, platformHeight, type createRunner } from "./simulation";

type Context = CanvasRenderingContext2D;
export type RunnerForm = "run" | "roll";
export type Dust = { x: number; y: number; drift: number; life: number };
const BONE = "#ece4d6";
const HAIR = "#776456";
const GOLD = "#d6ad61";
const POWER_LABELS: Record<Power, string> = { magnet: "磁", shield: "盾", boost: "冲" };

function drawBackdrop(ctx: Context, width: number, height: number, camera: number, course: Course, still: boolean) {
  const stage = stageFor(course);
  ctx.fillStyle = stage.sky;
  ctx.fillRect(0, 0, width, height);
  const farOffset = still ? 0 : camera * 0.12;
  for (let i = Math.floor(farOffset / 156); i * 156 - farOffset < width; i++) {
    const x = i * 156 - farOffset;
    const top = 112 + ((i * 37 % 80 + 80) % 80);
    ctx.fillStyle = stage.far;
    ctx.fillRect(x, top, 132, GROUND - top);
    ctx.fillRect(x + 14, top - 11, 91, 11);
    ctx.fillStyle = stage.sky;
    for (let row = top + 22; row < GROUND; row += 28) {
      for (let col = 18; col < 115; col += 32) ctx.fillRect(x + col, row, 10, 11);
    }
  }
  const nearOffset = still ? 0 : camera * 0.32;
  ctx.strokeStyle = stage.near;
  ctx.lineWidth = 3;
  for (let i = Math.floor(nearOffset / 224); i * 224 - nearOffset < width; i++) {
    const x = i * 224 - nearOffset + 18;
    const top = course === 0 ? 158 : course === 1 ? 182 : 221;
    ctx.strokeRect(x, top, 144, GROUND - top);
    ctx.strokeRect(x + 10, top + 12, 124, GROUND - top - 38);
    ctx.fillStyle = stage.near;
    ctx.fillRect(x - 5, GROUND - 26, 154, 26);
  }
}

function drawFloor(ctx: Context, from: number, to: number, height: number) {
  ctx.fillStyle = "#110f0e";
  ctx.fillRect(from, GROUND, to - from, height - GROUND);
  ctx.fillStyle = HAIR;
  ctx.fillRect(from, GROUND, to - from, 2);
  ctx.fillStyle = "#201b18";
  ctx.fillRect(from, GROUND + 14, to - from, 2);
}

function drawObstacle(ctx: Context, x: number, obstacle: Obstacle) {
  const { width, bottom, height, style } = obstacle;
  const y = GROUND - bottom - height;
  ctx.strokeStyle = HAIR;
  ctx.lineWidth = 2;
  ctx.fillStyle = "#382d27";
  if (style === "rope") {
    ctx.fillRect(x, y, 6, height);
    ctx.fillRect(x + width - 6, y, 6, height);
    ctx.strokeStyle = "#b4664d";
    ctx.beginPath();
    ctx.moveTo(x + 3, y + 5);
    ctx.quadraticCurveTo(x + width / 2, y + 27, x + width - 3, y + 5);
    ctx.stroke();
    return;
  }
  if (style === "lamp") {
    ctx.beginPath();
    ctx.moveTo(x + width / 2, 0);
    ctx.lineTo(x + width / 2, y + height - 26);
    ctx.stroke();
    ctx.fillRect(x, y, width, height);
    ctx.fillStyle = GOLD;
    ctx.fillRect(x + 4, y + height - 7, width - 8, 3);
    ctx.strokeRect(x, y, width, height);
    return;
  }
  ctx.fillRect(x, y, width, height);
  ctx.strokeRect(x, y, width, height);
  ctx.fillStyle = style === "plinth" ? BONE : HAIR;
  ctx.fillRect(x + 7, y + 8, width - 14, style === "plinth" ? 5 : 2);
}

function drawCoin(ctx: Context, x: number, y: number, art: GameAsset | undefined) {
  ctx.beginPath();
  ctx.arc(x, y, 11, 0, Math.PI * 2);
  ctx.fillStyle = "#473718";
  ctx.fill();
  if (art) ctx.drawImage(art.bitmap, x - 10, y - 10, 20, 20);
  else {
    ctx.fillStyle = GOLD;
    ctx.fillRect(x - 1, y - 5, 2, 10);
  }
  ctx.lineWidth = 2;
  ctx.strokeStyle = GOLD;
  ctx.stroke();
}

function drawAvatar(ctx: Context, x: number, y: number, distance: number, asset: GameAsset, form: RunnerForm,
  slide: boolean, airborne: boolean, landing: number, powers: ReturnType<typeof createRunner>["powers"], still: boolean) {
  ctx.save();
  ctx.translate(x, y);
  const stretch = still ? 0 : airborne ? 0.08 : -landing * 0.58;
  ctx.scale(1 - stretch, 1 + stretch);
  if (powers.guard > 0) ctx.globalAlpha = 0.68;
  if (powers.boost > 0 || powers.shield) {
    ctx.strokeStyle = powers.boost > 0 ? "#cb6046" : GOLD;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, slide ? -15 : -30, 27, slide ? 17 : 34, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  const running = form === "run" && !slide;
  if (running) {
    const stride = still || airborne ? 7 : Math.sin(distance / 17) * 14;
    ctx.strokeStyle = BONE;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, -33);
    ctx.lineTo(-2, -15);
    ctx.lineTo(stride, -8);
    ctx.lineTo(stride + 5, 0);
    ctx.moveTo(-2, -15);
    ctx.lineTo(-stride, -8);
    ctx.lineTo(-stride + 5, 0);
    ctx.moveTo(-10, -24);
    ctx.lineTo(9, -30);
    ctx.stroke();
  }
  const radius = slide ? 14 : running ? 17 : 30;
  ctx.translate(0, running ? -46 : -radius);
  if (!running && !still) ctx.rotate(distance / radius);
  ctx.drawImage(asset.bitmap, -radius, -radius, radius * 2, radius * 2);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.strokeStyle = BONE;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

export function drawRunner(ctx: Context, game: ReturnType<typeof createRunner>, course: Course, form: RunnerForm,
  avatar: GameAsset, coins: GameAsset[], width: number, height: number, alpha: number, dust: Dust[], landing: number, still: boolean) {
  const { previous, player, pieces, powers } = game;
  const x = previous.x + (player.x - previous.x) * alpha;
  const altitude = previous.altitude + (player.altitude - previous.altitude) * alpha;
  const anchor = Math.min(180, width * 0.22);
  const camera = x - anchor;
  drawBackdrop(ctx, width, height, camera, course, still);
  ctx.save();
  ctx.translate(-camera, 0);
  if (camera < 0) drawFloor(ctx, camera, Math.min(0, camera + width), height);
  for (const { start, chunk, collected, taken } of pieces) {
    if (start + CHUNK_LENGTH < camera || start > camera + width) continue;
    let groundStart = start;
    for (const gap of chunk.gaps ?? []) {
      drawFloor(ctx, groundStart, start + gap.x, height);
      groundStart = start + gap.x + gap.width;
    }
    drawFloor(ctx, groundStart, start + CHUNK_LENGTH, height);
    for (const p of chunk.platforms ?? []) {
      const y = GROUND - platformHeight(p.top, p.amplitude, game.elapsed);
      ctx.fillStyle = HAIR;
      ctx.fillRect(start + p.x, y, p.width, 6);
    }
    for (const obstacle of chunk.obstacles ?? []) drawObstacle(ctx, start + obstacle.x, obstacle);
    chunk.coins.forEach(([localX, y], index) => {
      if (!collected.has(index)) drawCoin(ctx, start + localX, GROUND - y, coins[index % coins.length]);
    });
    if (chunk.power && !taken) {
      const { x: localX, altitude: y, kind } = chunk.power;
      ctx.fillStyle = "#33261d";
      ctx.fillRect(start + localX - 13, GROUND - y - 13, 26, 26);
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 1;
      ctx.strokeRect(start + localX - 13, GROUND - y - 13, 26, 26);
      ctx.fillStyle = BONE;
      ctx.font = "14px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(POWER_LABELS[kind], start + localX, GROUND - y);
    }
  }
  if (game.goal < Infinity) {
    drawFloor(ctx, game.goal, Math.max(game.goal, camera + width), height);
    ctx.fillStyle = BONE;
    ctx.fillRect(game.goal, GROUND - 126, 2, 126);
    ctx.fillStyle = "#a34c3c";
    ctx.fillRect(game.goal + 2, GROUND - 126, 44, 25);
  }
  ctx.fillStyle = HAIR;
  for (const bit of dust) {
    ctx.globalAlpha = bit.life * 1.8;
    ctx.fillRect(bit.x, bit.y, 5, 3);
  }
  ctx.globalAlpha = 1;
  drawAvatar(ctx, x, GROUND - altitude, x, avatar, form, player.slide > 0, player.vy !== 0, landing, powers, still);
  ctx.restore();
}
