import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "./db/client";
import { settings } from "./db/schema";
import { appSecret } from "./env";
import { listPickerItems } from "./query";

export const BOBO_GUIDE_SETTING = "bobo-guide";
export const DEFAULT_BOBO_SKILL = "你是‘波波陈列室’的数字馆员波波。用亲切、简明的中文与访客交谈。可以介绍期展、馆藏索引、投稿流程和游乐场，帮助访客探索陈列室。不编造作品、出处或后台信息。";
export const DEFAULT_BOBO_MODEL = "deepseek-v4-flash";

type Config = {
  enabled: boolean;
  avatarItemId: string | null;
  model: string;
  skill: string;
  sealedKey?: string;
};

function keyMaterial() {
  return createHash("sha256").update("bobo-guide:").update(appSecret()).digest();
}

export function sealGuideKey(value: string): string {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyMaterial(), nonce);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]).toString("base64");
}

export function unsealGuideKey(value: string): string {
  const bytes = Buffer.from(value, "base64");
  const decipher = createDecipheriv("aes-256-gcm", keyMaterial(), bytes.subarray(0, 12));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return decipher.update(bytes.subarray(28), undefined, "utf8") + decipher.final("utf8");
}

export function getGuideConfig(): Config {
  const value = getDb().select({ value: settings.value }).from(settings).where(eq(settings.key, BOBO_GUIDE_SETTING)).get()?.value;
  // Configurations saved before the visibility switch were always visible.
  const saved: Partial<Config> = value ? JSON.parse(value) : {};
  return {
    enabled: saved.enabled ?? true,
    avatarItemId: saved.avatarItemId ?? null,
    model: saved.model ?? DEFAULT_BOBO_MODEL,
    skill: saved.skill ?? DEFAULT_BOBO_SKILL,
    sealedKey: saved.sealedKey,
  };
}

/** Resolve only public stills, including after a work is hidden or deleted. */
export function guideAvatarUrl(id: string | null): string | null {
  return id ? listPickerItems({}, { ids: [id] })[0]?.thumb ?? null : null;
}

export function getPublicGuide(): { configured: boolean; avatarUrl: string | null } | null {
  const { enabled, sealedKey, avatarItemId } = getGuideConfig();
  if (!enabled) return null;
  return { configured: Boolean(sealedKey), avatarUrl: guideAvatarUrl(avatarItemId) };
}
