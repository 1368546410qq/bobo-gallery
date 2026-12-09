import { eq } from "drizzle-orm";
import { getDb } from "../db/client";
import { adminUsers } from "../db/schema";
import { env } from "../env";
import { newAdminId } from "../ids";
import { hashPassword, verifyPassword } from "./password";

/** Seeds the single admin account from env on first boot. */
export async function ensureAdminUser(): Promise<void> {
  const db = getDb();
  const existing = db.select().from(adminUsers).get();
  if (existing) return;
  if (!env.ADMIN_PASSWORD) {
    throw new Error("ADMIN_PASSWORD is required on first boot to create the admin account");
  }
  const passwordHash = await hashPassword(env.ADMIN_PASSWORD);
  db.insert(adminUsers)
    .values({
      id: newAdminId(),
      username: env.ADMIN_USERNAME,
      passwordHash,
      role: "admin",
      createdAt: Date.now(),
    })
    .run();
}

export async function checkCredentials(username: string, password: string): Promise<boolean> {
  const row = getDb().select().from(adminUsers).where(eq(adminUsers.username, username)).get();
  if (!row) return false;
  return verifyPassword(password, row.passwordHash);
}

export async function changePassword(username: string, nextPassword: string): Promise<void> {
  const passwordHash = await hashPassword(nextPassword);
  getDb().update(adminUsers).set({ passwordHash }).where(eq(adminUsers.username, username)).run();
}
