export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  try {
    const { migrate } = await import("drizzle-orm/better-sqlite3/migrator");
    const { getDb } = await import("./lib/db/client");
    const { ensureAdminUser } = await import("./lib/auth/admin");
    migrate(getDb(), { migrationsFolder: process.env.MIGRATIONS_DIR ?? "./drizzle" });
    await ensureAdminUser();
  } catch (err) {
    console.error("[boot] migration/seed skipped:", err instanceof Error ? err.message : err);
  }
}
