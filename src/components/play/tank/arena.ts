export const ARENA = { width: 900, height: 580, radius: 16, speed: 176, turn: 3.5, shotSpeed: 390, cooldown: 0.68, roundSeconds: 100 };
export const COLORS = ["#ffd17d", "#68e0ce", "#fb8186", "#baa1ff"];
export const WALLS = [
  { x: 142, y: 112, w: 164, h: 14 }, { x: 142, y: 112, w: 14, h: 91 },
  { x: 594, y: 454, w: 164, h: 14 }, { x: 744, y: 377, w: 14, h: 91 },
  { x: 602, y: 100, w: 16, h: 112 }, { x: 282, y: 368, w: 16, h: 112 },
  { x: 393, y: 219, w: 14, h: 142 }, { x: 493, y: 219, w: 14, h: 142 },
  { x: 393, y: 219, w: 66, h: 14 }, { x: 441, y: 347, w: 66, h: 14 },
  { x: 112, y: 302, w: 121, h: 14 }, { x: 667, y: 264, w: 121, h: 14 },
  { x: 397, y: 82, w: 112, h: 14 }, { x: 391, y: 484, w: 112, h: 14 },
];
const SPAWNS = [{ x: 63, y: 64, angle: .65 }, { x: 837, y: 516, angle: -2.49 },
  { x: 837, y: 64, angle: 2.49 }, { x: 63, y: 516, angle: -.65 }];
export type Driver = { id: string; name: string; skin: string | null };
export type Command = { move: number; turn: number; aim?: number; fire: boolean };
export const IDLE: Command = { move: 0, turn: 0, fire: false };
export type Tank = Driver & { x: number; y: number; angle: number; hp: number; cooldown: number; shield: number; color: string };
export type Shot = { id: number; owner: string; x: number; y: number; vx: number; vy: number; life: number; bounces: number; color: string };
export type Arena = { tanks: Tank[]; shots: Shot[]; time: number; nextShot: number; finished: boolean; winner: string | null };

export function createArena(drivers: Driver[]): Arena {
  return { tanks: drivers.map((driver, i) => ({ ...driver, ...SPAWNS[i], color: COLORS[i], hp: 3, cooldown: 0, shield: 0 })),
    shots: [], time: ARENA.roundSeconds, nextShot: 0, finished: false, winner: null };
}

function solid(x: number, y: number, r: number) {
  if (x < r || y < r || x > ARENA.width - r || y > ARENA.height - r) return true;
  return WALLS.some((wall) => {
    const dx = x - Math.max(wall.x, Math.min(x, wall.x + wall.w));
    const dy = y - Math.max(wall.y, Math.min(y, wall.y + wall.h));
    return dx * dx + dy * dy < r * r;
  });
}

function overlap(x: number, y: number, tank: Tank, tanks: Tank[]) {
  const diameterSquared = (ARENA.radius * 2) ** 2;
  return tanks.some((other) => other !== tank && other.hp > 0 && (x - other.x) ** 2 + (y - other.y) ** 2 < diameterSquared);
}

export function updateArena(arena: Arena, delta: number, commands: ReadonlyMap<string, Command>) {
  if (arena.finished) return;
  arena.time = Math.max(0, arena.time - delta);
  for (const tank of arena.tanks) {
    if (tank.hp <= 0) continue;
    const { move, turn, aim, fire } = commands.get(tank.id) ?? IDLE;
    const offset = aim === undefined ? 0 : Math.atan2(Math.sin(aim - tank.angle), Math.cos(aim - tank.angle));
    const maxTurn = ARENA.turn * delta;
    tank.angle += aim === undefined ? turn * maxTurn : Math.max(-maxTurn, Math.min(maxTurn, offset));
    tank.angle = Math.atan2(Math.sin(tank.angle), Math.cos(tank.angle));
    const travel = move * ARENA.speed * delta * (move < 0 ? .68 : 1);
    const nextX = tank.x + Math.cos(tank.angle) * travel;
    const nextY = tank.y + Math.sin(tank.angle) * travel;
    if (!solid(nextX, tank.y, ARENA.radius) && !overlap(nextX, tank.y, tank, arena.tanks)) tank.x = nextX;
    if (!solid(tank.x, nextY, ARENA.radius) && !overlap(tank.x, nextY, tank, arena.tanks)) tank.y = nextY;
    tank.cooldown = Math.max(0, tank.cooldown - delta);
    tank.shield = Math.max(0, tank.shield - delta);
    if (!fire || tank.cooldown > 0 || (aim !== undefined && Math.abs(offset) > .24)) continue;
    const dx = Math.cos(tank.angle), dy = Math.sin(tank.angle);
    tank.cooldown = ARENA.cooldown;
    arena.shots.push({ id: arena.nextShot++, owner: tank.id, x: tank.x + dx * 12, y: tank.y + dy * 12,
      vx: dx * ARENA.shotSpeed, vy: dy * ARENA.shotSpeed, life: 3.5, bounces: 0, color: tank.color });
  }
  for (const shot of arena.shots) {
    shot.life -= delta;
    const steps = Math.ceil(ARENA.shotSpeed * delta / 4);
    for (let step = 0; step < steps && shot.life > 0; step++) {
      const x = shot.x + shot.vx * delta / steps, y = shot.y + shot.vy * delta / steps;
      const wallX = solid(x, shot.y, 3), wallY = solid(shot.x, y, 3);
      const corner = !wallX && !wallY && solid(x, y, 3);
      if (wallX || corner) shot.vx *= -1; else shot.x = x;
      if (wallY || corner) shot.vy *= -1; else shot.y = y;
      if ((wallX || wallY || corner) && ++shot.bounces > 4) shot.life = 0;
      const hit = arena.tanks.find((tank) => tank.hp > 0 && !tank.shield && (tank.id !== shot.owner || shot.bounces > 0) &&
        (tank.x - shot.x) ** 2 + (tank.y - shot.y) ** 2 <= (ARENA.radius + 3) ** 2);
      if (hit && shot.life > 0) { hit.hp--; hit.shield = .6; shot.life = 0; }
    }
  }
  arena.shots = arena.shots.filter((shot) => shot.life > 0);
  const alive = arena.tanks.filter((tank) => tank.hp > 0).sort((a, b) => b.hp - a.hp);
  if (alive.length <= 1 || arena.time <= 0) {
    arena.finished = true;
    arena.winner = alive[0]?.hp !== alive[1]?.hp ? alive[0]?.id ?? null : null;
  }
}

export function pilot(arena: Arena, id: string): Command {
  const bot = arena.tanks.find((tank) => tank.id === id);
  const rival = arena.tanks.find((tank) => tank.id !== id && tank.hp > 0);
  if (!bot || !rival) return IDLE;
  const distance = Math.hypot(rival.x - bot.x, rival.y - bot.y);
  const target = Math.atan2(rival.y - bot.y, rival.x - bot.x);
  const sweep = [0, .54, -.54, 1.1, -1.1, 1.7, -1.7, Math.PI];
  const direction = sweep.map((offset) => target + offset).find((angle) =>
    [30, 55, 80].every((step) => !solid(bot.x + Math.cos(angle) * step, bot.y + Math.sin(angle) * step, 20))) ?? target;
  const phase = Math.floor(arena.time * 2) % 5;
  return { move: distance > 145 ? .76 : -.55, aim: phase === 0 ? target : direction, turn: 0, fire: phase <= 2 };
}
