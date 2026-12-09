import "./_env";
import path from "node:path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { getDb } from "../src/lib/db/client";
import { ensureAdminUser } from "../src/lib/auth/admin";

async function main() {
  const db = getDb();
  migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  console.log("migrations applied");
  await ensureAdminUser();
  console.log("admin account ready");
}

main().catch((err) => {
  console.error("migration failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
