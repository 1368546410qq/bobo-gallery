import Matter from "matter-js";
import type { Body } from "matter-js";

const { Bodies, Body: RigidBody, Composite, Engine, Events } = Matter;

export const WIDTH = 400;
export const HEIGHT = 640;
export const WARNING_Y = 116;
const WALL = 96;
const DROP_COOLDOWN = 0.5;
const DROP_GRACE = 1;
const DANGER_LIMIT = 2;

type Pose = { x: number; y: number; angle: number };
export type Ball = {
  body: Body;
  level: number;
  previous: Pose;
  droppedAt: number | null;
  bornAt: number;
  dangerSince: number | null;
};
export type Merge = { x: number; y: number; level: number; points: number; largest: boolean };

export function levelRadii(count: number) {
  return Array.from({ length: count }, (_, level) => 18 * (150 / 18) ** (level / (count - 1)));
}

export function createMergePhysics(count: number, random = Math.random) {
  const radii = levelRadii(count);
  const engine = Engine.create({
    enableSleeping: true, positionIterations: 10, velocityIterations: 8,
    gravity: { x: 0, y: 1, scale: 0.0015 },
  });
  const wall = { isStatic: true, friction: 0.28, restitution: 0.05 };
  // Side walls extend above the open mouth so even the largest ball enters straight down.
  Composite.add(engine.world, [
    Bodies.rectangle(-WALL / 2, HEIGHT / 2 - 360, WALL, HEIGHT + 720, wall),
    Bodies.rectangle(WIDTH + WALL / 2, HEIGHT / 2 - 360, WALL, HEIGHT + 720, wall),
    Bodies.rectangle(WIDTH / 2, HEIGHT + WALL / 2, WIDTH + WALL * 2, WALL, wall),
  ]);

  const balls = new Map<number, Ball>();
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
  let danger = false;
  let failed = false;
  let aim = WIDTH / 2;
  const roll = () => Math.floor(random() * Math.min(5, count));
  let current = roll();
  let next = roll();

  const boundX = (x: number, r: number) => Math.max(r + 1, Math.min(WIDTH - r - 1, x));

  function add(level: number, x: number, y: number, dropped: boolean): Ball {
    const radius = radii[level];
    const body = Bodies.circle(boundX(x, radius), Math.min(y, HEIGHT - radius), radius, {
      restitution: 0.12, friction: 0.26, frictionStatic: 0.44, frictionAir: 0.009,
      slop: 0.1, sleepThreshold: 45,
    }, 32);
    const ball = {
      body, level, previous: { ...body.position, angle: body.angle },
      droppedAt: dropped ? time : null, bornAt: time, dangerSince: null,
    };
    balls.set(body.id, ball);
    Composite.add(engine.world, body);
    return ball;
  }

  function resolveContacts(merges: Merge[]) {
    for (const [a, b] of contacts) {
      const first = balls.get(a), second = balls.get(b);
      if (!first || !second || first.level !== second.level) continue;
      // Removing both from the map also locks them against any later pair in this step.
      balls.delete(a);
      balls.delete(b);
      Composite.remove(engine.world, [first.body, second.body]);
      const x = (first.body.position.x + second.body.position.x) / 2;
      const y = (first.body.position.y + second.body.position.y) / 2;
      const largest = first.level === count - 1;
      const level = largest ? first.level : first.level + 1;
      const points = (level + 1) * (level + 2) / 2 * (largest ? 10 : 1);
      if (!largest) {
        const merged = add(level, x, y, false);
        RigidBody.setVelocity(merged.body, {
          x: (first.body.velocity.x + second.body.velocity.x) * 0.35,
          y: (first.body.velocity.y + second.body.velocity.y) * 0.35,
        });
      }
      merges.push({ x, y, level, points, largest });
    }
    contacts.length = 0;
  }

  function spawnPosition() {
    const radius = radii[current];
    const x = boundX(aim, radius);
    let y = radius + 8;
    for (const { body, level } of balls.values()) {
      const gap = radius + radii[level] + 1;
      const dx = x - body.position.x;
      if (Math.abs(dx) < gap) {
        y = Math.min(y, body.position.y - Math.sqrt(gap * gap - dx * dx));
      }
    }
    return { x, y };
  }

  const ready = () => !failed && time + 1e-8 >= nextDrop;

  return {
    balls, radii,
    get time() { return time; },
    get current() { return current; },
    get next() { return next; },
    get danger() { return danger; },
    get failed() { return failed; },
    get ready() { return ready(); },
    aimAt(x: number) { aim = x; },
    nudge(dx: number) { aim = boundX(aim + dx, radii[current]); },
    guide: spawnPosition,
    drop() {
      if (!ready()) return false;
      const { x, y } = spawnPosition();
      add(current, x, y, true);
      current = next;
      next = roll();
      nextDrop = time + DROP_COOLDOWN;
      return true;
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
      for (let i = 0; i < 2; i++) {
        time += seconds / 2;
        Engine.update(engine, seconds * 500);
        resolveContacts(merges);
      }
      danger = false;
      for (const ball of balls.values()) {
        if (ball.body.position.y - radii[ball.level] >= WARNING_Y) {
          ball.dangerSince = null;
          continue;
        }
        if (ball.droppedAt !== null && time - ball.droppedAt < DROP_GRACE) continue;
        ball.dangerSince ??= time;
        danger = true;
        if (time - ball.dangerSince >= DANGER_LIMIT) failed = true;
      }
      return merges;
    },
    dispose() {
      Events.off(engine, "collisionStart collisionActive", remember);
      Composite.clear(engine.world, false);
      Engine.clear(engine);
      balls.clear();
    },
  };
}
