import { randomBytes } from "node:crypto";
import { createArena, IDLE, updateArena, type Arena, type Command, type Driver } from "@/components/play/tank/arena";

type Member = { driver: Driver; input: Command; seen: number; commandAt: number };
type Room = { code: string; host: string; seats: number; members: Map<string, Member>; arena: Arena | null; updated: number; tick: number };
const ROOM_TTL = 30 * 60_000;
const MEMBER_TTL = 20_000;
const inputTtl = 450;
const ROOM_LIMIT = 100;
const rooms = new Map<string, Room>();

export function roomSnapshot(room: Room, player: string) {
  // Opaque room-local identities are enough to identify tanks on the client.
  return { code: room.code, host: room.members.get(room.host)?.driver.id, seats: room.seats,
    players: [...room.members.values()].map(({ driver }) => driver), arena: room.arena,
    player: room.members.get(player)?.driver.id };
}

function cleanup(now: number) {
  for (const [code, room] of rooms) {
    if (now - room.updated > ROOM_TTL) { rooms.delete(code); continue; }
    for (const [id, member] of room.members) if (now - member.seen > MEMBER_TTL) leaveRoom(room, id);
  }
}

export function leaveRoom(room: Room, id: string) {
  const member = room.members.get(id);
  if (!member) return;
  room.members.delete(id);
  const tank = room.arena?.tanks.find((tank) => tank.id === member.driver.id);
  if (tank && !room.arena?.finished) tank.hp = 0;
  if (!room.members.size) rooms.delete(room.code);
  else if (room.host === id) room.host = room.members.keys().next().value!;
}

function advance(room: Room, now: number) {
  const arena = room.arena;
  if (!arena || arena.finished) return;
  const commands = new Map([...room.members.values()].map((member) => [member.driver.id, now - member.commandAt < inputTtl ? member.input : IDLE]));
  room.tick = Math.max(room.tick, now - 300);
  const step = 1000 / 60;
  for (; room.tick + step <= now; room.tick += step) updateArena(arena, 1 / 60, commands);
}

function addMember(room: Room, visitor: { id: string; name: string }, skin: string, now: number) {
  room.members.set(visitor.id, { driver: { id: randomBytes(8).toString("hex"), name: visitor.name, skin }, input: IDLE, seen: now, commandAt: now });
  room.updated = now;
}

export function createRoom(visitor: { id: string; name: string }, skin: string, seats: number, now = Date.now()) {
  cleanup(now);
  if (rooms.size >= ROOM_LIMIT || [...rooms.values()].some((room) => room.host === visitor.id)) return null;
  let code: string;
  do { code = randomBytes(4).toString("hex").toUpperCase(); } while (rooms.has(code));
  const room: Room = { code, members: new Map(), host: visitor.id, seats, arena: null, updated: now, tick: now };
  addMember(room, visitor, skin, now);
  rooms.set(code, room);
  return room;
}

export function findRoom(code: string, now = Date.now()) {
  cleanup(now);
  return rooms.get(code);
}

export function joinRoom(room: Room, visitor: { id: string; name: string }, skin: string, now = Date.now()) {
  if (room.members.has(visitor.id)) return !!touchRoom(room, visitor.id, undefined, now);
  if (room.arena && !room.arena.finished || room.members.size >= room.seats) return false;
  addMember(room, visitor, skin, now);
  return true;
}

export function startRoom(room: Room, id: string, now = Date.now()) {
  if (room.host !== id || room.members.size < 2 || (room.arena && !room.arena.finished)) return false;
  room.tick = now;
  room.arena = createArena([...room.members.values()].map(({ driver }) => driver));
  for (const member of room.members.values()) member.input = IDLE;
  return true;
}

export function touchRoom(room: Room, id: string, input?: Command, now = Date.now()) {
  const member = room.members.get(id);
  if (!member) return false;
  advance(room, now);
  member.seen = now;
  room.updated = now;
  if (input) { member.input = input; member.commandAt = now; }
  return true;
}

export type TankRoomSnapshot = ReturnType<typeof roomSnapshot>;
