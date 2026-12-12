import { CHUNK_LENGTH, ENDLESS_MAX_SPEED, STAGES, stageFor, type Chunk, type Course, type Power } from "./course";

export const RUNNER_WIDTH = 960;
export const RUNNER_HEIGHT = 400;
export const GROUND = 310;
const GRAVITY = 1660;
const JUMP_SPEED = 680;
const STAND_HEIGHT = 62;
const SLIDE_HEIGHT = 27;
const HALF_WIDTH = 16;

type Action = "jump" | "slide";
type Player = { x: number; altitude: number; vy: number; jumps: number; slide: number; platform: number };
export type Piece = { start: number; chunk: Chunk; collected: Set<number>; taken: boolean };
export type RunnerSummary = {
  distance: number; coins: number; totalCoins: number; score: number; cleared: boolean; stars: number;
};

export const platformHeight = (top: number, amplitude: number, elapsed: number) => top + amplitude * Math.sin(elapsed * 2.4);
const overlaps = (x: number, start: number, width: number, pad = HALF_WIDTH) => x + pad > start && x - pad < start + width;
const groundAt = (piece: Piece, x: number) => !piece.chunk.gaps?.some((gap) => x >= piece.start + gap.x && x < piece.start + gap.x + gap.width);
const makePiece = (start: number, chunk: Chunk): Piece => ({ start, chunk, collected: new Set(), taken: false });
const heightOf = (player: Player) => player.slide > 0 ? SLIDE_HEIGHT : STAND_HEIGHT;

function belowGround(state: Player, pieces: Piece[]) {
  const piece = pieces.find(({ start }) => state.x >= start && state.x < start + CHUNK_LENGTH);
  return piece ? !groundAt(piece, state.x) : false;
}

function movePlayer(state: Player, pieces: Piece[], elapsed: number, dt: number, speed: number, action: Action | null, boosted: boolean) {
  state.x += speed * dt;
  state.slide = Math.max(0, state.slide - dt);
  if (action === "slide") {
    state.slide = 0.8;
    if (state.altitude > 0 && state.platform < 0) state.vy = Math.min(state.vy, -520);
  } else if (action === "jump" && state.jumps < 2) {
    state.slide = 0;
    state.jumps++;
    state.vy = JUMP_SPEED;
    state.platform = -1;
  }

  const previous = state.altitude;
  state.vy -= GRAVITY * dt;
  state.altitude += state.vy * dt;
  // Once the runner drops below a ledge, reaching its far edge does not lift them back onto it.
  let surface = boosted || (previous >= 0 && !belowGround(state, pieces)) ? 0 : -Infinity;
  let platform = -1;
  for (const { start, chunk } of pieces) {
    for (const p of chunk.platforms ?? []) {
      const x = start + p.x;
      const top = platformHeight(p.top, p.amplitude, elapsed);
      const previousTop = platformHeight(p.top, p.amplitude, elapsed - dt);
      if (overlaps(state.x, x, p.width, 10) && top > surface &&
          (state.platform === x || previous >= previousTop - 1)) {
        surface = top;
        platform = x;
      }
    }
  }
  const riding = platform >= 0 && state.platform === platform;
  const contact = state.vy <= 0 && (state.altitude <= surface || riding);
  const landed = contact && !riding && (state.platform !== platform || previous > surface + 4);
  if (contact) {
    state.altitude = surface;
    state.vy = 0;
    state.jumps = 0;
    state.platform = platform;
  } else {
    state.platform = -1;
    if (previous === 0 && state.altitude < 0 && state.jumps === 0) state.jumps = 1;
  }
  return landed;
}

function hitsObstacle(state: Player, pieces: Piece[]) {
  return pieces.some(({ start, chunk }) => chunk.obstacles?.some((o) =>
    overlaps(state.x, start + o.x + 3, o.width - 6) && state.altitude < o.bottom + o.height - 3 &&
    state.altitude + heightOf(state) > o.bottom + 3));
}

const startPlayer = (): Player => ({ x: 0, altitude: 0, vy: 0, jumps: 0, slide: 0, platform: -1 });

/** Explore reachable states using the same 60 Hz motion and hitboxes as an actual run. */
export function canPassChunk(chunk: Chunk, speed: number, phase = 0) {
  const piece = makePiece(0, chunk);
  const dt = 1 / 60;
  let states = [startPlayer()];
  for (let tick = 1; tick * speed * dt <= CHUNK_LENGTH + 36; tick++) {
    const next = new Map<string, Player>();
    for (const state of states) {
      // Attempt new input every fourth tick. All intervening ticks still resolve collisions.
      const actions: (Action | null)[] = [null];
      if (tick % 4 === 1) {
        if (state.jumps < 2) actions.push("jump");
        if (state.slide <= 0.1) actions.push("slide");
      }
      for (const action of actions) {
        const copy = { ...state };
        movePlayer(copy, [piece], phase + tick * dt, dt, speed, action, false);
        if (copy.altitude < -24 || hitsObstacle(copy, [piece])) continue;
        const key = [Math.round(copy.altitude / 12), Math.round(copy.vy / 90), copy.jumps, Math.ceil(copy.slide * 12), copy.platform].join(",");
        if (!next.has(key)) next.set(key, copy);
      }
    }
    if (!next.size) return false;
    states = [...next.values()];
  }
  return states.some(({ altitude, slide }) => Math.abs(altitude) < 1 && slide === 0);
}

export function createRunner(course: Course, random = Math.random) {
  const stage = stageFor(course);
  const goal = course === "endless" ? Infinity : stage.goal;
  const player = startPlayer();
  const previous = { x: player.x, altitude: player.altitude };
  const pieces: Piece[] = [];
  let nextStart = 0;
  let lastChunk: Chunk | undefined;
  let elapsed = 0, coinCount = 0, totalCoins = 0;
  let magnet = 0, boost = 0, shield = false, guard = 0;
  let pending: Action | null = null;
  let finished = false, cleared = false;

  function fillCourse() {
    while (nextStart <= player.x + RUNNER_WIDTH && nextStart < goal) {
      const pool: readonly Chunk[] = course === "endless"
        ? STAGES[Math.min(2, Math.floor(nextStart / 4800))].chunks : stage.chunks;
      const choices = pool.filter((one) => one !== lastChunk);
      const chunk = nextStart === 0 && course === 0 ? pool[0] : choices[Math.floor(random() * choices.length)];
      pieces.push(makePiece(nextStart, chunk));
      lastChunk = chunk;
      nextStart += CHUNK_LENGTH;
      totalCoins += chunk.coins.length;
    }
    while (pieces[0]?.start + CHUNK_LENGTH < player.x - 360) pieces.shift();
  }
  fillCourse();

  function usePower(power: Power) {
    if (power === "shield") shield = true;
    else if (power === "magnet") magnet = 8;
    else boost = 3;
  }

  function takeDamage(fell: boolean) {
    if (!shield) { finished = true; return; }
    shield = false;
    guard = 0.8;
    if (fell) {
      const piece = pieces.find(({ start }) => player.x >= start && player.x < start + CHUNK_LENGTH);
      const gap = piece?.chunk.gaps?.find(({ x, width }) => overlaps(player.x, piece.start + x, width, 40));
      if (piece && gap) player.x = piece.start + gap.x + gap.width + 2;
      player.altitude = player.vy = player.jumps = 0;
      player.platform = -1;
    }
  }

  return {
    player, previous, pieces, goal,
    get elapsed() { return elapsed; },
    get finished() { return finished; },
    get powers() { return { magnet, boost, shield, guard }; },
    action(action: Action) { pending = action; },
    clearInput() { pending = null; },
    summary(): RunnerSummary {
      const distance = Math.floor(Math.min(player.x, goal) / 10);
      const ratio = coinCount / Math.max(1, totalCoins);
      return { distance, coins: coinCount, totalCoins, score: distance + coinCount * 5, cleared,
        stars: cleared ? ratio >= 0.75 ? 3 : ratio >= 0.4 ? 2 : 1 : 0 };
    },
    step(dt: number) {
      if (finished) return false;
      previous.x = player.x;
      previous.altitude = player.altitude;
      elapsed += dt;
      magnet = Math.max(0, magnet - dt);
      boost = Math.max(0, boost - dt);
      guard = Math.max(0, guard - dt);
      const speed = course === "endless" ? Math.min(ENDLESS_MAX_SPEED, 420 + elapsed * 2) : stage.speed;
      const landed = movePlayer(player, pieces, elapsed, dt, speed * (boost > 0 ? 1.23 : 1), pending, boost > 0);
      pending = null;

      for (const piece of pieces) {
        const { start, chunk, collected } = piece;
        for (const [index, [x, y]] of chunk.coins.entries()) {
          if (collected.has(index)) continue;
          if (Math.hypot(start + x - player.x, y - player.altitude - heightOf(player) / 2) < (magnet > 0 ? 135 : 31)) {
            collected.add(index);
            coinCount++;
          }
        }
        const power = chunk.power;
        if (power && !piece.taken && Math.hypot(start + power.x - player.x, power.altitude - player.altitude - heightOf(player) / 2) < 36) {
          piece.taken = true;
          usePower(power.kind);
        }
      }
      if (boost === 0 && player.altitude < -46) takeDamage(true);
      else if (boost === 0 && guard === 0 && hitsObstacle(player, pieces)) takeDamage(false);
      if (!finished && player.x >= goal) { cleared = finished = true; }
      fillCourse();
      return landed;
    },
  };
}
