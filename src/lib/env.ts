import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATA_DIR: z.string().default("./data"),
  ADMIN_USERNAME: z.string().default("admin"),
  ADMIN_PASSWORD: z.string().optional(),
  APP_SECRET: z.string().optional(),
  BASE_URL: z.string().default("http://localhost:3000"),
  COOKIE_SECURE: z.string().optional(),
  MAX_UPLOAD_MB: z.coerce.number().default(200),
  DAILY_UPLOAD_QUOTA_MB: z.coerce.number().default(1024),
  FFMPEG_PATH: z.string().default("ffmpeg"),
  FFPROBE_PATH: z.string().default("ffprobe"),
});

export const env = schema.parse(process.env);

export const dataDir = path.resolve(env.DATA_DIR);

export const blobsDir = path.join(dataDir, "blobs");
export const derivedDir = path.join(dataDir, "derived");
export const tmpDir = path.join(dataDir, "tmp");

export const dbPath = path.join(dataDir, "app.db");

for (const dir of [dataDir, blobsDir, derivedDir, tmpDir]) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

let cachedSecret: string | undefined;

/** Signing secret for session cookies and IP hashing. Falls back to a persisted local file. */
export function appSecret(): string {
  if (cachedSecret) return cachedSecret;
  if (env.APP_SECRET && env.APP_SECRET.length >= 32) {
    cachedSecret = env.APP_SECRET;
    return cachedSecret;
  }
  const file = path.join(dataDir, ".secret");
  if (existsSync(file)) {
    cachedSecret = readFileSync(file, "utf8").trim();
    if (cachedSecret.length >= 32) return cachedSecret;
  }
  const generated = randomBytes(32).toString("hex");
  writeFileSync(file, generated, { mode: 0o600 });
  cachedSecret = generated;
  return cachedSecret;
}

/**
 * Explicit Secure-cookie override. undefined means "decide from the request protocol":
 * defaulting to secure just because NODE_ENV=production locks you out of http://localhost.
 */
export function cookieSecureOverride(): boolean | undefined {
  if (env.COOKIE_SECURE === "true") return true;
  if (env.COOKIE_SECURE === "false") return false;
  return undefined;
}
