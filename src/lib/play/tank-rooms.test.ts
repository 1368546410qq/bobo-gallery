import { it, expect } from "vitest";
import { createRoom, findRoom, joinRoom, leaveRoom, roomSnapshot, startRoom, touchRoom } from "./tank-rooms";
import { ARENA, createArena, updateArena } from "@/components/play/tank/arena";

const visitor = (id: string) => ({ id, name: "访客 " + id });
const skin = "/media/sample/thumb.webp";

it("runs private rooms for two through four visitors and rejects excess seats and a non-host start", () => {
  for (const seats of [2, 3, 4]) {
    const room = createRoom(visitor("host"), skin, seats, 1000)!;
    expect(startRoom(room, "host", 1001)).toBe(false);
    for (let i = 1; i < seats; i++) expect(joinRoom(room, visitor(String(i)), skin, 1001)).toBe(true);
    expect(joinRoom(room, visitor("overflow"), skin, 1002)).toBe(false);
    expect(startRoom(room, "1", 1002)).toBe(false);
    expect(startRoom(room, "host", 1002)).toBe(true);
    const initial = roomSnapshot(room, "host");
    expect(initial.arena?.tanks).toHaveLength(seats);
    expect(initial.players[0]).not.toHaveProperty("visitorId");
    expect(initial.players[0].id).not.toBe("host");
    const before = initial.arena!.tanks[0].x;
    expect(touchRoom(room, "host", { move: 1, turn: 0, fire: true }, 1010)).toBe(true);
    expect(touchRoom(room, "1", undefined, 1190)).toBe(true);
    expect(roomSnapshot(room, "1").arena!.tanks[0].x).toBeGreaterThan(before);
    expect(roomSnapshot(room, "1").arena!.shots).toHaveLength(1);
    leaveRoom(room, "host");
    expect(roomSnapshot(room, "1").host).toBe(roomSnapshot(room, "1").player);
    expect(findRoom(room.code, 22000)).toBeUndefined();
  }
});

it("reflects shots off the arena boundary and ends a round when one driver remains", () => {
  const arena = createArena([visitor("a"), visitor("b")].map((driver) => ({ ...driver, skin })));
  arena.shots = [{ id: 0, owner: "a", x: ARENA.width - 5, y: 380, vx: ARENA.shotSpeed, vy: 0, bounces: 0, life: 2, color: "white" }];
  updateArena(arena, 1 / 60, new Map());
  expect(arena.shots[0]).toMatchObject({ vx: -ARENA.shotSpeed, bounces: 1 });
  arena.tanks[1].hp = 0;
  updateArena(arena, 1 / 60, new Map());
  expect(arena).toMatchObject({ finished: true, winner: "a" });
});
