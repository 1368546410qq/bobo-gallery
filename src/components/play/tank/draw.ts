import { ARENA, WALLS, type Arena } from "./arena";

export function drawArena(ctx: CanvasRenderingContext2D, arena: Arena, skins: Map<string, HTMLImageElement>, self: string, still: boolean) {
  ctx.fillStyle = "#131119";
  ctx.fillRect(0, 0, ARENA.width, ARENA.height);
  ctx.beginPath();
  for (let x = 24; x < ARENA.width; x += 24) { ctx.moveTo(x, 0); ctx.lineTo(x, ARENA.height); }
  for (let y = 24; y < ARENA.height; y += 24) { ctx.moveTo(0, y); ctx.lineTo(ARENA.width, y); }
  ctx.strokeStyle = "#24202d";
  ctx.stroke();
  ctx.strokeStyle = "#786989";
  ctx.strokeRect(1, 1, ARENA.width - 2, ARENA.height - 2);
  for (const wall of WALLS) {
    ctx.fillStyle = "#30263b";
    ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
    ctx.strokeRect(wall.x + .5, wall.y + .5, wall.w - 1, wall.h - 1);
  }
  for (const shot of arena.shots) {
    ctx.beginPath();
    ctx.moveTo(shot.x - shot.vx * .045, shot.y - shot.vy * .045);
    ctx.lineTo(shot.x, shot.y);
    ctx.strokeStyle = shot.color;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath(); ctx.arc(shot.x, shot.y, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = "#fff5e0"; ctx.fill();
  }
  for (const tank of arena.tanks) {
    if (!tank.hp) continue;
    const skin = tank.skin ? skins.get(tank.skin) : null;
    ctx.save();
    ctx.translate(tank.x, tank.y);
    if (tank.id === self || tank.shield) {
      ctx.beginPath(); ctx.arc(0, 0, 25, 0, Math.PI * 2);
      ctx.strokeStyle = tank.color; ctx.lineWidth = tank.shield ? 3 : 1; ctx.stroke();
    }
    ctx.rotate(tank.angle);
    ctx.fillStyle = "#0e0c12";
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = tank.color;
    for (const y of [-17, 11]) { ctx.fillRect(-16, y, 32, 6); ctx.strokeRect(-16, y, 32, 6); }
    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, ARENA.radius, 0, Math.PI * 2);
    ctx.fillStyle = tank.color; ctx.fill(); ctx.clip();
    if (skin?.complete && skin.naturalWidth) {
      const edge = Math.min(skin.naturalWidth, skin.naturalHeight);
      ctx.drawImage(skin, (skin.naturalWidth - edge) / 2, (skin.naturalHeight - edge) / 2, edge, edge, -16, -16, 32, 32);
    }
    ctx.restore();
    // Render the high-contrast turret above the visitor's artwork.
    const fired = Math.max(0, tank.cooldown - ARENA.cooldown + .13) / .13;
    const barrel = 28 - (still ? 0 : 4 * fired);
    ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(barrel, 0);
    ctx.lineCap = "round"; ctx.lineWidth = 11; ctx.strokeStyle = "#0b0a10"; ctx.stroke();
    ctx.lineWidth = 5; ctx.strokeStyle = "#fff5e0"; ctx.stroke();
    if (fired > .35 && !still) {
      ctx.beginPath(); ctx.arc(barrel + 6, 0, fired * 5, 0, Math.PI * 2);
      ctx.fillStyle = "#ffcf70"; ctx.fill();
    }
    ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fillStyle = tank.color; ctx.fill();
    ctx.restore();
    ctx.fillStyle = tank.color;
    ctx.font = "bold 12px monospace"; ctx.textAlign = "center";
    ctx.fillText(tank.name, tank.x, tank.y - 30, 105);
  }
}
