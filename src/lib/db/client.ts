import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { dbPath } from "../env";
import * as schema from "./schema";

export type Db = BetterSQLite3Database<typeof schema>;

const registry = globalThis as unknown as { __boboDb?: Db };

export function getDb(): Db {
  if (!registry.__boboDb) {
    const sqlite = new Database(dbPath);
    sqlite.pragma("journal_mode = WAL");
    sqlite.pragma("foreign_keys = ON");
    sqlite.pragma("busy_timeout = 5000");
    registry.__boboDb = drizzle(sqlite, { schema });
  }
  return registry.__boboDb;
}
