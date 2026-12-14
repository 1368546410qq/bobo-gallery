import type { GameAsset } from "../assets";
import type { MergeStats } from "./program";

const CARD = { width: 720, height: 900, center: 360, ring: 172, hero: 105, ringY: 380, token: 26 } as const;

export async function makeShareCard({ assets, names, discovered, stats, score, date, label }: {
  assets: GameAsset[]; names: readonly string[]; discovered: readonly number[]; stats: MergeStats; score: number; date: string; label: string;
}) {
  const canvas = document.createElement("canvas");
  canvas.width = CARD.width;
  canvas.height = CARD.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("画布不可用");
  const ctx = context;
  ctx.fillStyle = "#141210";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#645049";
  ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  function text(value: string, y: number, font: string, color = "#f2ede4") {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.fillText(value, CARD.center, y, 620);
  }

  function token(asset: GameAsset, x: number, y: number, radius: number, lit: boolean) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = "#2a2723";
    ctx.fill();
    ctx.lineWidth = lit ? 2 : 1;
    ctx.strokeStyle = lit ? "#e37b60" : "#645049";
    ctx.clip();
    if (lit) ctx.drawImage(asset.bitmap, x - radius, y - radius, radius * 2, radius * 2);
    ctx.stroke();
    ctx.restore();
  }

  text("合成大波波", 105, "bold 56px serif");
  text(`${label} · ${date}`, 165, "24px sans-serif", "#c9b9ad");
  const hero = Math.max(0, stats.highest);
  for (const [index, asset] of assets.entries()) {
    const angle = index / assets.length * Math.PI * 2 - Math.PI / 2;
    token(asset, CARD.center + Math.cos(angle) * CARD.ring, CARD.ringY + Math.sin(angle) * CARD.ring,
      CARD.token, discovered.includes(index));
  }
  if (assets[hero]) token(assets[hero], CARD.center, CARD.ringY, CARD.hero, true);
  if (discovered.length === assets.length) {
    ctx.fillStyle = "#141210";
    ctx.fillRect(CARD.center - 52, 456, 104, 34);
    ctx.strokeStyle = "#e37b60";
    ctx.strokeRect(CARD.center - 52, 456, 104, 34);
    text("全图鉴", 473, "22px serif", "#e37b60");
  }
  text(names[hero] ?? "", 605, "28px serif");
  text(`${score} 分`, 679, "bold 68px serif", "#e37b60");
  text(`连锁 ${stats.maxChain}  ·  合成 ${stats.merges}  ·  投放 ${stats.drops}`, 766, "26px sans-serif");
  text(`发现 ${discovered.length} / ${assets.length} · 波波陈列室`, 823, "22px sans-serif", "#c9b9ad");

  return new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => {
    if (blob) resolve(blob);
    else reject(new Error("无法生成图片"));
  }, "image/png"));
}
