import type { GameId, PickerConfig } from "./catalog";

export type Crop = { x: number; y: number; zoom: number };
export type Selection = { id: string; crop: Crop };
export type PlaySet = { game: GameId; slots: (Selection | null)[]; extras: Record<string, Selection> };
export const DEFAULT_CROP: Crop = { x: 0.5, y: 0.5, zoom: 1 };
export const MAX_ZOOM = 4;
const PRECISION = 1000;
const MAX_CODE_LENGTH = 2048;
const CODE_GAMES = ["merge", "ninja", "runner", "tank"] as const;
const ID = /^[\w-]{1,64}$/;
const KEY = /^[a-z][a-z0-9-]{0,19}$/;
type Entry = [string, number, number, number];

const pack = ({ id, crop }: Selection): Entry => [
  id, Math.round(crop.x * PRECISION), Math.round(crop.y * PRECISION), Math.round(crop.zoom * PRECISION),
];

function unpack(value: unknown): Selection {
  if (!Array.isArray(value) || value.length !== 4) throw new Error("invalid slot");
  const [id, x, y, zoom] = value;
  if (typeof id !== "string" || !ID.test(id) || ![x, y, zoom].every(Number.isSafeInteger) ||
      x < 0 || x > PRECISION || y < 0 || y > PRECISION || zoom < PRECISION || zoom > MAX_ZOOM * PRECISION) {
    throw new Error("invalid crop");
  }
  return { id, crop: { x: x / PRECISION, y: y / PRECISION, zoom: zoom / PRECISION } };
}

/** ASCII tuples keep the URL small. Sort extra keys so hashes are stable. */
export function encodeSet(set: PlaySet): string {
  const slots = set.slots.map((item) => item ? pack(item) : null);
  while (slots.length && slots.at(-1) === null) slots.pop();
  const extras = Object.keys(set.extras).sort().map((key) => [key, pack(set.extras[key])]);
  return btoa(JSON.stringify([1, CODE_GAMES.indexOf(set.game), slots, extras]))
    .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function decodeSet(code: string): PlaySet | null {
  if (typeof code !== "string" || code.length > MAX_CODE_LENGTH || !/^[\w-]+$/.test(code)) return null;
  try {
    const value: unknown = JSON.parse(atob(code.replaceAll("-", "+").replaceAll("_", "/")));
    if (!Array.isArray(value) || value.length !== 4 || value[0] !== 1 || !Number.isInteger(value[1])) return null;
    const game = CODE_GAMES[value[1]];
    const [, , slots, extras] = value;
    if (!game || !Array.isArray(slots) || slots.length > 11 || !Array.isArray(extras) || extras.length > 4) return null;
    const named: Record<string, Selection> = {};
    for (const entry of extras) {
      if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== "string" || !KEY.test(entry[0]) || Object.hasOwn(named, entry[0])) return null;
      named[entry[0]] = unpack(entry[1]);
    }
    return { game, slots: slots.map((entry) => entry === null ? null : unpack(entry)), extras: named };
  } catch {
    return null;
  }
}

export function selections(set: PlaySet): Selection[] {
  return [...set.slots.flatMap((item) => item ? [item] : []), ...Object.values(set.extras)];
}

export function fitsPicker(set: PlaySet, config: PickerConfig): boolean {
  const slots = set.slots.filter(Boolean);
  const all = selections(set);
  return set.slots.length <= config.max && slots.length >= config.min &&
    Object.keys(set.extras).every((key) => config.extras?.some((slot) => slot.key === key)) &&
    new Set(all.map(({ id }) => id)).size === all.length;
}

export function clampCrop(crop: Crop, width: number, height: number): Crop {
  const halfSide = Math.min(width, height) / crop.zoom / 2;
  const bound = (value: number, half: number) => Math.max(half, Math.min(1 - half, value));
  return { ...crop, x: bound(crop.x, halfSide / width), y: bound(crop.y, halfSide / height) };
}
