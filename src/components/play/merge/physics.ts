import Matter from "matter-js";
import type { Body } from "matter-js";
import { seededRandom } from "@/lib/play/random";
import { makeDraw, type Power } from "./mechanics";
import { BODY, DRAW, MERGE, type MergeMode } from "./tuning";

const { Bodies, Body: RigidBody, Composite, Engine, Events, Sleeping } = Matter;

export const WIDTH = 400;
export const HEIGHT = 640;
export const WARNING_Y = 116;

type Pose = { x: number; y: number; angle: number };
export type Ball = {
  body: Body;
  level: number;
  previous: Pose;
  droppedAt: number | null;
  bornAt: number;
  dangerSince: number | null;
};
export type Merge = { x: number; y: number; level: number; points: number; largest: boolean; time: number };
type Attraction = Merge & { start: number; sources: { x: number; y: number; angle: number }[]; velocity: Matter.Vector };

export function levelRadii(count: number) {
  return Array.from({ length: count }, (_, level) =>
    BODY.minRadius * (BODY.maxRadius / BODY.minRadius) ** (level / Math.max(1, count - 1)));
}

export function createMergePhysics(count: number, random = Math.random, mode: MergeMode = "classic") {
  const radii = levelRadii(count);
  const engine = Engine.create({
    enableSleeping: true, positionIterations: BODY.positionIterations, velocityIterations: BODY.velocityIterations,
    gravity: { x: 0, y: 1, scale: BODY.gravity },
  });
  const { wallSize, wallExtension } = BODY;
  const wall = { isStatic: true, friction: BODY.wallFriction, restitution: BODY.wallRestitution };
  // Side walls extend above the open mouth so even the largest ball enters straight down.
  Composite.add(engine.world, [
    Bodies.rectangle(-wallSize / 2, (HEIGHT - wallExtension) / 2, wallSize, HEIGHT + wallExtension, wall),
    Bodies.rectangle(WIDTH + wallSize / 2, (HEIGHT - wallExtension) / 2, wallSize, HEIGHT + wallExtension, wall),
    Bodies.rectangle(WIDTH / 2, HEIGHT + wallSize / 2, WIDTH + wallSize * 2, wallSize, wall),
  ]);

  const balls = new Map<number, Ball>();
  const attractions: Attraction[] = [];
  const contacts: [number, number][] = [];
  const remember = ({ pairs }: Matter.IEventCollision<Matter.Engine>) => {
    for (const { bodyA, bodyB } of pairs) {
      if (balls.has(bodyA.id) && balls.has(bodyB.id)) contacts.push([bodyA.id, bodyB.id]);
    }
  };
  Events.on(engine, "collisionStart", remember);
  Events.on(engine, "collisionActive", remember);

  let time = 0;
  let nextDrop = 0;
  let held: number | null = null;
  let holdUsed = false;
  let drops = 0;
  let lastDroppedLevel: number | null = null;
  let dangerLimit: number = MERGE.dangerLimit;
  let dangerRemaining: number | null = null;
  let failed = false;
  let aim = WIDTH / 2;
  let bufferedAim: number | null = null;
  const roll = makeDraw(count, random);
  let current = roll();
  let next = roll();
  const shakeRandom = seededRandom(Math.floor((current * count + next + 1) * 2654435761) >>> 0);

  const boundX = (x: number, r: number) => Math.max(r + 1, Math.min(WIDTH - r - 1, x));

  function add(level: number, x: number, y: number, dropped: boolean): Ball {
    const radius = radii[level];
    const body = Bodies.circle(boundX(x, radius), Math.min(y, HEIGHT - radius), radius, {
      restitution: BODY.restitution, friction: BODY.friction, frictionStatic: BODY.frictionStatic, frictionAir: BODY.frictionAir,
      slop: BODY.slop, density: MERGE.density * (1 + MERGE.sizeDensityBonus * level / Math.max(1, count - 1)),
      sleepThreshold: MERGE.sleepThreshold,
    }, BODY.circleSides);
    const ball = {
      body, level, previous: { ...body.position, angle: body.angle },
      droppedAt: dropped ? time : null, bornAt: time, dangerSince: null,
    };
    balls.set(body.id, ball);
    Composite.add(engine.world, body);
    return ball;
  }

  function remove(...entries: Ball[]) {
    for (const entry of entries) balls.delete(entry.body.id);
    Composite.remove(engine.world, entries.map(({ body }) => body));
  }

  function resolveContacts(merges: Merge[]) {
    for (const [a, b] of contacts) {
      const first = balls.get(a), second = balls.get(b);
      if (!first || !second || first.level !== second.level) continue;
      // Removing both from the map also locks them against any later pair in this step.
      remove(first, second);
      const x = (first.body.position.x + second.body.position.x) / 2;
      const y = (first.body.position.y + second.body.position.y) / 2;
      const largest = first.level === count - 1;
      const level = largest ? first.level : first.level + 1;
      const points = (level + 1) * (level + 2) / 2 * (largest ? DRAW.largestBonus : 1);
      const merge = { x, y, level, points, largest, time };
      const vx = (first.body.velocity.x + second.body.velocity.x) * BODY.inheritVelocity;
      const vy = (first.body.velocity.y + second.body.velocity.y) * BODY.inheritVelocity;
      const scale = Math.min(1, MERGE.maxMergeSpeed / (Math.hypot(vx, vy) || 1));
      attractions.push({ ...merge, start: time, velocity: { x: vx * scale, y: vy * scale },
        sources: [first, second].map(({ body }) => ({ ...body.position, angle: body.angle })) });
      merges.push(merge);
    }
    contacts.length = 0;
  }

  function aimPoints(target = aim) {
    const radius = radii[current];
    const x = boundX(target, radius);
    let contactY = HEIGHT - radius;
    function check(level: number, position: { x: number; y: number }) {
      const gap = radius + radii[level] + 1;
      const dx = x - position.x;
      if (Math.abs(dx) < gap) {
        contactY = Math.min(contactY, position.y - Math.sqrt(gap * gap - dx * dx));
      }
    }
    for (const { body, level } of balls.values()) check(level, body.position);
    for (const entry of attractions) if (!entry.largest) {
      const r = radii[entry.level];
      check(entry.level, { x: boundX(entry.x, r), y: Math.min(entry.y, HEIGHT - r) });
    }
    return { x, y: Math.min(radius + BODY.spawnInset, contactY), contactY };
  }

  const ready = () => !failed && time + 1e-8 >= nextDrop;

  function drop(target: number) {
    if (!ready()) return false;
    const { x, y } = aimPoints(target);
    add(current, x, y, true);
    lastDroppedLevel = current;
    current = next;
    next = roll();
    holdUsed = false;
    drops++;
    nextDrop = time + MERGE.cooldown;
    bufferedAim = null;
    return true;
  }

  return {
    balls, radii, attractions,
    get time() { return time; },
    get current() { return current; },
    get next() { return next; },
    get held() { return held; },
    get canHold() { return mode !== "daily" && !holdUsed && !failed; },
    get drops() { return drops; },
    get lastDroppedLevel() { return lastDroppedLevel; },
    get settled() {
      return !attractions.length && [...balls.values()].every(({ body }) => body.isSleeping);
    },
    get danger() { return dangerRemaining !== null; },
    get dangerRemaining() { return dangerRemaining; },
    get failed() { return failed; },
    get ready() { return ready(); },
    setAssist(assist: boolean) { dangerLimit = assist ? MERGE.assistDangerLimit : MERGE.dangerLimit; },
    aimAt(x: number) { aim = x; },
    nudge(dx: number) { aim = boundX(aim + dx, radii[current]); },
    guide: aimPoints,
    drop() { return drop(aim); },
    requestDrop() {
      if (!drop(aim) && !failed) bufferedAim = aim;
    },
    clearBuffer() { bufferedAim = null; },
    hold() {
      if (mode === "daily" || holdUsed || failed) return false;
      bufferedAim = null;
      const previous = current;
      current = held ?? next;
      if (held === null) next = roll();
      held = previous;
      holdUsed = true;
      return true;
    },
    targets(power: Power) {
      if (mode === "daily") return [];
      return [...balls.values()].filter(({ level }) => power === "pop" ? level < DRAW.popMaxLevel : level < count - 1);
    },
    usePower(power: Power, target?: Ball) {
      if (failed) return false;
      if (power === "shake") {
        if (!balls.size) return false;
        for (const { body } of balls.values()) {
          Sleeping.set(body, false);
          RigidBody.setVelocity(body, { x: (shakeRandom() * 2 - 1) * BODY.shakeSpeedX, y: BODY.shakeSpeedY });
        }
        return true;
      }
      if (mode === "daily" || !target || !balls.has(target.body.id)) return false;
      if ((power === "pop" && target.level >= DRAW.popMaxLevel) || (power === "upgrade" && target.level >= count - 1)) return false;
      const { x, y } = target.body.position;
      const upgraded = target.level + 1;
      remove(target);
      if (power === "upgrade") {
        const replacement = add(upgraded, x, y, false);
        replacement.dangerSince = target.dangerSince;
      }
      return true;
    },
    clearHalf() {
      if (mode !== "zen") return 0;
      const candidates = [
        ...[...balls.values()].map((ball) => ({ y: ball.body.position.y - radii[ball.level], ball })),
        ...attractions.filter((entry) => !entry.largest).map((entry) => ({ y: entry.y - radii[entry.level], entry })),
      ].sort((a, b) => a.y - b.y);
      const selected = candidates.slice(0, Math.ceil(candidates.length * MERGE.zenClearFraction));
      for (const candidate of selected) {
        if ("ball" in candidate) remove(candidate.ball);
        else attractions.splice(attractions.indexOf(candidate.entry), 1);
      }
      return selected.length;
    },
    step(seconds: number): Merge[] {
      if (failed) return [];
      for (const ball of balls.values()) {
        ball.previous.x = ball.body.position.x;
        ball.previous.y = ball.body.position.y;
        ball.previous.angle = ball.body.angle;
      }
      const merges: Merge[] = [];
      // Substeps reduce tunneling without changing the shell's fixed 60 Hz clock.
      const substep = seconds / BODY.substeps;
      for (let i = 0; i < BODY.substeps; i++) {
        time += substep;
        while (attractions.length && time - attractions[0].start >= MERGE.attract) {
          const entry = attractions.shift()!;
          if (!entry.largest) RigidBody.setVelocity(add(entry.level, entry.x, entry.y, false).body, entry.velocity);
        }
        Engine.update(engine, substep * 1000);
        resolveContacts(merges);
      }
      dangerRemaining = null;
      for (const ball of balls.values()) {
        if (mode === "zen") break;
        if (ball.body.position.y - radii[ball.level] >= WARNING_Y) {
          ball.dangerSince = null;
          continue;
        }
        if (ball.droppedAt !== null && time - ball.droppedAt < MERGE.dropGrace) continue;
        ball.dangerSince ??= time;
        const remaining = dangerLimit - (time - ball.dangerSince);
        dangerRemaining = Math.min(dangerRemaining ?? remaining, remaining);
        if (remaining <= 0) failed = true;
      }
      if (bufferedAim !== null) drop(bufferedAim);
      return merges;
    },
    dispose() {
      Events.off(engine, "collisionStart", remember);
      Events.off(engine, "collisionActive", remember);
      Composite.clear(engine.world, false);
      Engine.clear(engine);
      balls.clear();
      attractions.length = 0;
    },
  };
}
