import { CHUNK_LENGTH, chunkDifficulty, endlessPool, endlessSpeed, routeCoins, selectChunk, stageFor, type Chunk, type Course, type Power } from "./course";
import { MOTION, REWARDS, ROUTE } from "./tuning";

export const RUNNER_WIDTH = 960;
export const RUNNER_HEIGHT = 400;
export const GROUND = 310;
const STAND_HEIGHT = 62;
const SLIDE_HEIGHT = 27;
const HALF_WIDTH = 16;

type Action = "jump" | "slide";
type Player = {
  x: number; altitude: number; vy: number; jumps: number; slide: number; platform: number;
  coyote: number; buffer: number; jumpHeld: boolean; slideHeld: boolean; padGrace: number;
};
const LETTERS = "BOBO";
export type Piece = {
  start: number; chunk: Chunk; collected: Set<number>; taken: boolean; close: Set<number>; passed: Set<number>;
  broken: Set<number>; letter?: { value: string; x: number; altitude: number; taken: boolean };
};
export type RunnerSummary = {
  distance: number; coins: number; totalCoins: number; score: number; cleared: boolean; stars: number; nearMisses: number;
  timeMs: number; continued: boolean;
  bestCombo: number; boosts: number; bobo: number; broken: number; revived: boolean;
};

export const platformHeight = (top: number, amplitude: number, elapsed: number) => top + amplitude * Math.sin(elapsed * 2.4);
const overlaps = (x: number, start: number, width: number, pad = HALF_WIDTH) => x + pad > start && x - pad < start + width;
const groundAt = (piece: Piece, x: number) => !piece.chunk.gaps?.some((gap) =>
  x >= piece.start + gap.x + MOTION.edge && x < piece.start + gap.x + gap.width - MOTION.edge);
const makePiece = (start: number, chunk: Chunk): Piece => ({
  start, chunk, collected: new Set(), taken: false, close: new Set(), passed: new Set(), broken: new Set(),
});
const heightOf = (player: Player) => player.slide > 0 || player.slideHeld ? SLIDE_HEIGHT : STAND_HEIGHT;

function press(state: Player, action: Action, hold: boolean) {
  if (action === "jump") {
    state.buffer = MOTION.jumpBuffer;
    state.jumpHeld = true;
  } else {
    state.slide = MOTION.slideTap;
    state.slideHeld = hold;
    if (state.altitude > 0 && state.platform < 0) state.vy = Math.min(state.vy, -MOTION.airSlideSpeed);
  }
}

function belowGround(state: Player, pieces: Piece[]) {
  const piece = pieces.find(({ start }) => state.x >= start && state.x < start + CHUNK_LENGTH);
  return piece ? !groundAt(piece, state.x) : false;
}

function movePlayer(state: Player, pieces: Piece[], elapsed: number, dt: number, speed: number, boosted: boolean) {
  const beforeX = state.x;
  state.x += speed * dt;
  const wasSliding = heightOf(state) === SLIDE_HEIGHT;
  state.slide = Math.max(0, state.slide - dt);
  state.padGrace = Math.max(0, state.padGrace - dt);
  // Keep the crouch through the trailing edge of an overhead obstacle.
  if (wasSliding && state.slide <= dt && pieces.some(({ start, chunk, broken }) => chunk.obstacles?.some((o, i) =>
    !broken.has(i) && o.bottom > 0 && overlaps(state.x, start + o.x + MOTION.edge, o.width - MOTION.edge * 2) &&
    state.altitude + SLIDE_HEIGHT <= o.bottom + MOTION.edge &&
    state.altitude + STAND_HEIGHT > o.bottom + MOTION.edge))) state.slide = dt * 2;
  if (state.buffer > 0 && state.jumps < 2) {
    state.jumps = state.coyote > 0 && state.jumps === 0 ? 1 : 2;
    state.slide = 0;
    state.slideHeld = false;
    const speed = MOTION.jumpSpeed * (state.jumps === 2 ? Math.sqrt(MOTION.secondJumpHeight) : 1);
    state.vy = speed * (state.jumpHeld ? 1 : MOTION.releaseSpeed);
    state.platform = -1;
    state.coyote = state.buffer = 0;
  }
  state.buffer = Math.max(0, state.buffer - dt);
  state.coyote = Math.max(0, state.coyote - dt);

  const previous = state.altitude;
  state.vy -= MOTION.gravity * (state.vy < 0 ? MOTION.fallGravity : 1) * dt;
  state.altitude += state.vy * dt;
  // Once the runner drops below a ledge, reaching its far edge does not lift them back onto it.
  let surface = boosted || (previous >= 0 && !belowGround(state, pieces)) ? 0 : -Infinity;
  let platform = -1;
  for (const { start, chunk } of pieces) {
    for (const p of chunk.platforms ?? []) {
      const x = start + p.x;
      const top = platformHeight(p.top, p.amplitude, elapsed);
      const previousTop = platformHeight(p.top, p.amplitude, elapsed - dt);
      if (overlaps(state.x, x, p.width, MOTION.edge) && top > surface &&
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
    state.coyote = MOTION.coyote;
    if (surface === 0 && state.padGrace === 0 && pieces.some(({ start, chunk }) => chunk.pads?.some((pad) =>
      state.x + MOTION.edge >= start + pad.x && beforeX - MOTION.edge <= start + pad.x + pad.width))) {
      state.vy = MOTION.padLaunch;
      state.jumpHeld = false;
      state.padGrace = MOTION.padGrace;
    }
  } else {
    state.platform = -1;
  }
  return landed;
}

function clearance(state: Player, o: NonNullable<Chunk["obstacles"]>[number]) {
  return Math.max(state.altitude - (o.bottom + o.height - MOTION.edge), o.bottom + MOTION.edge - state.altitude - heightOf(state));
}

function hitsObstacle(state: Player, pieces: Piece[]) {
  return pieces.some(({ start, chunk, broken }) => chunk.obstacles?.some((o, i) => !broken.has(i) &&
    overlaps(state.x, start + o.x + MOTION.edge, o.width - MOTION.edge * 2) && clearance(state, o) < 0));
}

const startPlayer = (): Player => ({
  x: 0, altitude: 0, vy: 0, jumps: 0, slide: 0, platform: -1, coyote: MOTION.coyote,
  buffer: 0, jumpHeld: false, slideHeld: false, padGrace: 0,
});

/** Explore reachable states using the same 60 Hz motion and hitboxes as an actual run. */
export function planChunk(chunk: Chunk, speed: number, phase = 0, initial = startPlayer(), jumpOnly = false) {
  const piece = makePiece(0, chunk);
  const dt = 1 / 60;
  type Plan = { tick: number; action: Action }[];
  let states = [{ state: initial, plan: [] as Plan }];
  for (let tick = 1; tick * speed * dt <= CHUNK_LENGTH + 36; tick++) {
    const next = new Map<string, (typeof states)[number]>();
    for (const { state, plan } of states) {
      // Attempt new input every fourth tick. All intervening ticks still resolve collisions.
      const actions: (Action | null)[] = [null];
      if (tick % 4 === 1) {
        if (state.jumps < 2) actions.push("jump");
        if (!jumpOnly && state.slide <= 0.1) actions.push("slide");
      }
      for (const action of actions) {
        const copy = { ...state };
        if (action) press(copy, action, false);
        movePlayer(copy, [piece], phase + tick * dt, dt, speed, false);
        if (copy.altitude < -MOTION.fallLimit || (copy.padGrace === 0 && hitsObstacle(copy, [piece]))) continue;
        const key = [Math.round(copy.altitude / 12), Math.round(copy.vy / 90), copy.jumps, Math.ceil(copy.slide * 12), copy.platform].join(",");
        if (!next.has(key)) next.set(key, { state: copy, plan: action ? [...plan, { tick: tick - 1, action }] : plan });
      }
    }
    if (!next.size) return undefined;
    states = [...next.values()];
  }
  return states.find(({ state }) => Math.abs(state.altitude) < 1 && state.slide === 0)?.plan;
}

export const canPassChunk = (chunk: Chunk, speed: number, phase = 0) => planChunk(chunk, speed, phase) !== undefined;

export function createRunner(course: Course, random = Math.random, { daily = false, partner = false } = {}) {
  const stage = stageFor(course);
  const goal = course === "endless" ? Infinity : stage.goal;
  const player = startPlayer();
  const previous = { x: player.x, altitude: player.altitude };
  const pieces: Piece[] = [];
  const checkpointX = goal * ROUTE.checkpointFraction;
  let nextStart = 0;
  const recent: string[] = [];
  let elapsed = 0, coinCount = 0, totalCoins = 0;
  let magnet = 0, boost = 0, shield = false, guard = 0, energy = 0;
  let nearMisses = 0, combo = 0, comboTier = 1, bestCombo = 0, lastCoinAt = -Infinity, coinScore = 0;
  let letters = 0, bobo = 0, boosts = 0, broken = 0;
  let challengeStreak = 0;
  let safeX = player.x;
  const events = { nearMiss: 0, impact: false, checkpoint: false, bobo: false, boost: false, broken: 0, tier: 0 };
  let finished = false, cleared = false, continued = false, revived = false;
  let checkpoint: {
    coins: number; nearMisses: number; coinScore: number; letters: number; bobo: number; boosts: number; broken: number; bestCombo: number;
  } | undefined;

  function fillCourse() {
    while (nextStart <= player.x + RUNNER_WIDTH && nextStart < goal) {
      const pool: readonly Chunk[] = course === "endless"
        ? endlessPool(nextStart / ROUTE.unitPerMeter) : stage.chunks;
      const index = nextStart / CHUNK_LENGTH;
      const difficulty = chunkDifficulty(nextStart / ROUTE.unitPerMeter, course === "endless" ? Infinity : nextStart / goal);
      const restIndex = challengeStreak >= ROUTE.breathEvery - 1 ? ROUTE.breathEvery - 1 : 0;
      const chunk = index === 0 && course !== "endless" ? pool[0] : selectChunk(pool, restIndex, recent, random, difficulty);
      challengeStreak = (chunk.tier ?? 3) === 3 ? challengeStreak + 1 : 0;
      const piece = makePiece(nextStart, { ...chunk, coins: routeCoins(chunk.coins) });
      if (course !== "endless" || index % REWARDS.letterEvery === 0) {
        const letterIndex = course === "endless" ? index / REWARDS.letterEvery : index;
        const [x, altitude] = random() < REWARDS.letterHighChance ? REWARDS.letterHigh : REWARDS.letterPosition;
        piece.letter = { value: LETTERS[letterIndex % LETTERS.length], x, altitude, taken: false };
      }
      pieces.push(piece);
      recent.push(chunk.id);
      if (recent.length > ROUTE.recentChunks) recent.shift();
      nextStart += CHUNK_LENGTH;
      totalCoins += piece.chunk.coins.length;
    }
    if (course === "endless") while (pieces[0]?.start + CHUNK_LENGTH < player.x - 360) pieces.shift();
  }
  fillCourse();

  function usePower(power: Power) {
    if (power === "shield") shield = true;
    else if (power === "magnet") magnet = REWARDS.magnetSeconds;
    else energy = REWARDS.fullEnergy;
  }

  function startBoost() {
    if (boost > 0) return;
    boosts++;
    events.boost = true;
    boost = REWARDS.boostSeconds;
    if (player.altitude < 0) recoverFromFall();
  }

  function recoverFromFall() {
    const piece = pieces.find(({ start }) => player.x >= start && player.x < start + CHUNK_LENGTH);
    const gap = piece?.chunk.gaps?.find(({ x, width }) => overlaps(player.x, piece.start + x, width, 40));
    const x = piece && gap ? Math.max(player.x, piece.start + gap.x + gap.width + 2) : player.x;
    Object.assign(player, startPlayer(), { x });
    Object.assign(previous, { x, altitude: 0 });
  }

  function takeDamage(fell: boolean) {
    events.impact = true;
    combo = 0;
    comboTier = 1;
    if (!shield) { finished = true; return; }
    shield = false;
    guard = REWARDS.shieldGuard;
    if (fell) recoverFromFall();
  }

  function collectCoin() {
    coinCount++;
    combo++;
    const tier = Math.min(REWARDS.maxTier, 1 + Math.floor(combo / REWARDS.coinsPerTier));
    if (tier !== comboTier) events.tier = tier;
    comboTier = tier;
    bestCombo = Math.max(bestCombo, combo);
    lastCoinAt = elapsed;
    coinScore += REWARDS.coinPoints * comboTier;
    energy = Math.min(REWARDS.fullEnergy, energy + REWARDS.energyPerCoin);
  }

  function nearMiss() {
    nearMisses++;
    events.nearMiss++;
    energy = Math.min(REWARDS.fullEnergy, energy + REWARDS.energyPerNearMiss);
  }

  return {
    player, previous, pieces, goal, checkpointX, events,
    get elapsed() { return elapsed; },
    get finished() { return finished; },
    get canContinue() { return !daily && finished && !cleared && !!checkpoint && !continued; },
    get canRevive() { return course === "endless" && !daily && finished && !revived && coinCount >= REWARDS.reviveCoins; },
    revive() {
      if (!this.canRevive) return;
      Object.assign(player, startPlayer(), { x: safeX });
      Object.assign(previous, { x: safeX, altitude: 0 });
      guard = REWARDS.reviveGuard;
      revived = true;
      finished = false;
    },
    activateBoost() {
      if (finished || boost > 0 || energy < REWARDS.fullEnergy) return false;
      energy = 0;
      startBoost();
      return true;
    },
    continueFromCheckpoint() {
      if (!this.canContinue || !checkpoint) return;
      Object.assign(player, startPlayer(), { x: checkpointX });
      Object.assign(previous, player);
      safeX = checkpointX;
      for (const piece of pieces) {
        if (piece.start < checkpointX) continue;
        piece.collected.clear();
        piece.close.clear();
        piece.passed.clear();
        piece.broken.clear();
        piece.taken = false;
        if (piece.letter) piece.letter.taken = false;
      }
      coinCount = checkpoint.coins;
      nearMisses = checkpoint.nearMisses;
      ({ coinScore, letters, bobo, boosts, broken, bestCombo } = checkpoint);
      combo = energy = 0;
      comboTier = 1;
      boost = magnet = 0;
      shield = false;
      guard = ROUTE.checkpointGuard;
      continued = true;
      finished = false;
    },
    get powers() {
      return { magnet, boost, shield, guard, energy, combo, comboTier, letters: LETTERS.slice(0, letters),
        balance: Math.max(0, coinCount - (revived ? REWARDS.reviveCoins : 0)) };
    },
    action(action: Action, hold = false) { press(player, action, hold); },
    release(action: Action) {
      if (action === "slide") player.slideHeld = false;
      else if (player.jumpHeld) {
        player.jumpHeld = false;
        if (player.vy > 0 && player.padGrace === 0) player.vy *= MOTION.releaseSpeed;
      }
    },
    clearInput() { player.buffer = 0; player.jumpHeld = player.slideHeld = false; },
    summary(): RunnerSummary {
      const distance = Math.floor(Math.min(player.x, goal) / ROUTE.unitPerMeter);
      const ratio = coinCount / Math.max(1, totalCoins);
      const stars = ratio >= ROUTE.starRatios[1] ? 3 : ratio >= ROUTE.starRatios[0] ? 2 : 1;
      return { distance, coins: coinCount, totalCoins, nearMisses, bestCombo, boosts, bobo, broken, revived,
        score: distance + coinScore + nearMisses * MOTION.nearMissPoints + bobo * REWARDS.boboPoints,
        cleared, continued, timeMs: Math.round(elapsed * 1000),
        stars: cleared ? Math.max(1, stars - (continued ? ROUTE.checkpointStarPenalty : 0)) : 0 };
    },
    step(dt: number) {
      events.impact = false;
      events.nearMiss = 0;
      events.checkpoint = false;
      events.bobo = false;
      events.boost = false;
      events.broken = events.tier = 0;
      if (finished) return false;
      previous.x = player.x;
      previous.altitude = player.altitude;
      elapsed += dt;
      if (elapsed - lastCoinAt > REWARDS.comboSeconds + 1e-9) {
        combo = 0;
        comboTier = 1;
      }
      magnet = Math.max(0, magnet - dt);
      boost = Math.max(0, boost - dt);
      guard = Math.max(0, guard - dt);
      const speed = course === "endless" ? endlessSpeed(player.x / ROUTE.unitPerMeter) : stage.speed;
      const landed = movePlayer(player, pieces, elapsed, dt, speed * (boost > 0 ? REWARDS.boostSpeed : 1), boost > 0 || guard > 0);

      if (!checkpoint && player.x >= checkpointX) {
        checkpoint = { coins: coinCount, nearMisses, coinScore, letters, bobo, boosts, broken, bestCombo };
        events.checkpoint = true;
      }

      for (const piece of pieces) {
        const { start, chunk, collected } = piece;
        for (const [i, obstacle] of (chunk.obstacles ?? []).entries()) {
          if (piece.passed.has(i)) continue;
          const x = start + obstacle.x;
          if (player.x - HALF_WIDTH >= x + obstacle.width - MOTION.edge) {
            piece.passed.add(i);
            if (boost === 0 && guard === 0 && piece.close.has(i)) nearMiss();
          } else if (overlaps(player.x, x + MOTION.edge, obstacle.width - MOTION.edge * 2)) {
            const margin = clearance(player, obstacle);
            if (margin < 0 && boost > 0) {
              piece.broken.add(i);
              events.broken++;
              broken++;
            }
            if (margin < 0 || boost > 0 || guard > 0 || player.padGrace > 0) {
              piece.close.delete(i);
              piece.passed.add(i);
            } else if (margin < MOTION.nearMiss) piece.close.add(i);
          }
        }
        const companion = partner && !daily;
        const powered = magnet > 0 || boost > 0;
        const radius = powered ? REWARDS.magnetRadius : REWARDS.pickupRadius + (companion ? 0 : REWARDS.soloRadiusBonus);
        const playerCenter = player.altitude + heightOf(player) / 2;
        const [partnerBehind, partnerAbove] = REWARDS.partnerOffset;
        for (const [index, [x, y]] of chunk.coins.entries()) {
          if (collected.has(index)) continue;
          if (Math.hypot(start + x - player.x, y - playerCenter) < radius ||
              (companion && Math.hypot(start + x - player.x + partnerBehind, y - player.altitude - partnerAbove) < REWARDS.partnerRadius)) {
            collected.add(index);
            collectCoin();
          }
        }
        const letter = piece.letter;
        if (letter && !letter.taken && Math.hypot(start + letter.x - player.x, letter.altitude - playerCenter) < radius) {
          letter.taken = true;
          if (letter.value === LETTERS[letters] && ++letters === LETTERS.length) {
            letters = 0;
            bobo++;
            shield = true;
            events.bobo = true;
          }
        }
        const power = chunk.power;
        if (power && !piece.taken && Math.hypot(start + power.x - player.x, power.altitude - player.altitude - heightOf(player) / 2) < REWARDS.powerRadius) {
          piece.taken = true;
          usePower(power.kind);
        }
      }
      if (boost === 0 && guard === 0 && player.altitude < -MOTION.fallLimit) takeDamage(true);
      else if (boost === 0 && guard === 0 && player.padGrace === 0 && hitsObstacle(player, pieces)) takeDamage(false);
      if (!finished && boost === 0 && guard === 0 && player.altitude === 0 && !belowGround(player, pieces) && !hitsObstacle(player, pieces)) safeX = player.x;
      if (!finished && player.x >= goal) { cleared = finished = true; }
      fillCourse();
      return landed;
    },
  };
}
