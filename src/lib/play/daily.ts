import { listPickerItems } from "../query";
import { eq } from "drizzle-orm";
import { getDb } from "../db/client";
import { settings } from "../db/schema";
import { type GameId } from "./catalog";
import { playDate } from "./random";
import { DEFAULT_CROP, type PlaySet } from "./share";

const DAILY_SIZE = { merge: 8, ninja: 6, runner: 1 } as const;

export function getDailySet(game: Exclude<GameId, "tank">, period = playDate()) {
  const db = getDb();
  const key = `play:daily:${game}:${period}`;
  const read = () => db.select({ value: settings.value }).from(settings).where(eq(settings.key, key)).get()?.value;
  let value = read();
  const size = DAILY_SIZE[game];
  if (!value) {
    const items = listPickerItems({ sort: "likes" }, { limit: size });
    if (items.length < size) return null;
    db.insert(settings).values({ key, value: JSON.stringify(items.map(({ id }) => id)) })
      .onConflictDoNothing().run();
    value = read();
  }
  if (!value) return null;
  let ids: unknown;
  try { ids = JSON.parse(value); } catch { return null; }
  if (!Array.isArray(ids) || ids.length !== size || !ids.every((id) => typeof id === "string") || new Set(ids).size !== size) return null;
  const byId = new Map(listPickerItems({}, { ids }).map((item) => [item.id, item]));
  const selected = ids.flatMap((id) => byId.get(id) ?? []);
  if (selected.length !== size) return null;
  const set: PlaySet = { game, slots: ids.map((id) => ({ id, crop: DEFAULT_CROP })), extras: {} };
  return { set, items: selected, circular: true };
}

export type DailySet = NonNullable<ReturnType<typeof getDailySet>>;
