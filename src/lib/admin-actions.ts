"use server";

import { existsSync } from "node:fs";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createSession, destroySession, getSession, type AdminSession } from "./auth";
import { checkCredentials } from "./auth/admin";
import { getDb } from "./db/client";
import { auditLog, comments, gameScores, items, likes, nameRequests, settings, visitors } from "./db/schema";
import { newAuditId } from "./ids";
import { getCoverItemIds, HOME_COVERS_SETTING_KEY } from "./query";
import { MAX_HOME_COVERS } from "./wall-order";
import { consume } from "./ratelimit";
import { storage } from "./storage";
import { ipHashFromHeaders } from "./upload-guard";
import { normalizeName } from "./visitor";
import { BOBO_GUIDE_SETTING, getGuideConfig, guideAvatarUrl, sealGuideKey } from "./bobo-guide";

type ActionState = { ok: boolean; message: string } | null;

const LOGIN_ATTEMPT_LIMIT = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_BATCH = 200;

export async function saveBoboGuideAction(form: FormData): Promise<void> {
  await requireAdmin();
  const model = String(form.get("model") ?? "").trim();
  const skill = String(form.get("skill") ?? "").trim();
  const key = String(form.get("key") ?? "").trim();
  if (!/^[a-z0-9._-]{1,80}$/i.test(model) || !skill || skill.length > 12000 || key.length > 256 || /\s/.test(key)) {
    redirect("/admin/bobo?invalid=1");
  }
  const clear = form.has("clearKey");
  const enabled = form.has("enabled");
  const requestedAvatar = String(form.get("avatarItemId") ?? "").trim();
  const db = getDb();
  const avatarReset = db.transaction((tx) => {
    // The selected item may have disappeared since the admin opened the form.
    const avatarItemId = guideAvatarUrl(requestedAvatar) ? requestedAvatar : null;
    const sealedKey = clear ? undefined : key ? sealGuideKey(key) : getGuideConfig().sealedKey;
    const value = JSON.stringify({ enabled, avatarItemId, model, skill, sealedKey });
    tx.insert(settings).values({ key: BOBO_GUIDE_SETTING, value })
      .onConflictDoUpdate({ target: settings.key, set: { value } }).run();
    tx.insert(auditLog).values({ id: newAuditId(), actorKind: "admin", action: "bobo_guide_config",
      detail: JSON.stringify({ enabled, avatarItemId, model, keyChanged: !!key || clear }), createdAt: Date.now() }).run();
    return Boolean(requestedAvatar && !avatarItemId);
  });
  revalidatePath("/");
  revalidatePath("/admin/bobo");
  redirect(avatarReset ? "/admin/bobo?saved=1&reset=1" : "/admin/bobo?saved=1");
}

/** Every mutation re-checks the session; the UI is never the guard. */
async function requireAdmin(): Promise<AdminSession> {
  const session = await getSession();
  if (!session) redirect("/admin/login");
  return session;
}

async function clientMeta(): Promise<{ ipHash: string; ua: string | null }> {
  const headerBag = await headers();
  return { ipHash: ipHashFromHeaders(headerBag), ua: headerBag.get("user-agent") };
}

function readIds(formData: FormData): string[] {
  const ids = formData
    .getAll("itemId")
    .map((value) => String(value).trim())
    .filter((value) => value.length > 0);
  return [...new Set(ids)].slice(0, MAX_BATCH);
}

function revalidateAdmin(): void {
  revalidatePath("/admin");
  revalidatePath("/admin/items");
  revalidatePath("/admin/audit");
  revalidatePath("/");
}

function appendAudit(input: {
  action: string;
  actorKind: "admin" | "visitor";
  itemId?: string | null;
  ipHash?: string | null;
  ua?: string | null;
  detail?: string | null;
}): void {
  getDb()
    .insert(auditLog)
    .values({
      id: newAuditId(),
      action: input.action,
      actorKind: input.actorKind,
      itemId: input.itemId ?? null,
      ipHash: input.ipHash ?? null,
      ua: input.ua ?? null,
      detail: input.detail ?? null,
      createdAt: Date.now(),
    })
    .run();
}

export async function loginAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { ipHash, ua } = await clientMeta();
  const attempt = consume(`login:${ipHash}`, LOGIN_ATTEMPT_LIMIT, LOGIN_WINDOW_MS);
  if (!attempt.allowed) {
    appendAudit({ action: "login_throttled", actorKind: "visitor", ipHash, ua });
    return { ok: false, message: "尝试次数过多，请 15 分钟后再试" };
  }

  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!username || !password) return { ok: false, message: "请填写用户名和密码" };

  const valid = await checkCredentials(username, password);
  if (!valid) {
    appendAudit({
      action: "login_failed",
      actorKind: "visitor",
      ipHash,
      ua,
      detail: JSON.stringify({ username }),
    });
    return { ok: false, message: "用户名或密码不正确" };
  }

  await createSession(username);
  appendAudit({
    action: "login",
    actorKind: "admin",
    ipHash,
    ua,
    detail: JSON.stringify({ username }),
  });
  redirect("/admin");
}

export async function logoutAction(): Promise<void> {
  const session = await requireAdmin();
  const { ipHash, ua } = await clientMeta();
  await destroySession();
  appendAudit({
    action: "logout",
    actorKind: "admin",
    ipHash,
    ua,
    detail: JSON.stringify({ username: session.username }),
  });
  redirect("/admin/login");
}

export async function approveItemsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const session = await requireAdmin();
  const ids = readIds(formData);
  if (ids.length === 0) return { ok: false, message: "先勾选要处理的条目" };

  const now = Date.now();
  const db = getDb();
  let touched = 0;
  db.transaction((tx) => {
    for (const id of ids) {
      const row = tx.select().from(items).where(eq(items.id, id)).get();
      if (!row) continue;
      tx.update(items)
        .set({
          status: "approved",
          approvedAt: now,
          approvedBy: session.username,
          rejectedReason: null,
        })
        .where(eq(items.id, id))
        .run();
      tx.insert(auditLog)
        .values({
          id: newAuditId(),
          action: "approve",
          actorKind: "admin",
          itemId: id,
          detail: JSON.stringify({ by: session.username, from: row.status }),
          createdAt: now,
        })
        .run();
      touched += 1;
    }
  });

  revalidateAdmin();
  return { ok: true, message: `已通过 ${touched} 条，已出现在公开墙上` };
}

export async function rejectItemsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const session = await requireAdmin();
  const ids = readIds(formData);
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 200);
  if (ids.length === 0) return { ok: false, message: "先勾选要处理的条目" };
  if (!reason) return { ok: false, message: "驳回需要填写理由" };

  const now = Date.now();
  const db = getDb();
  let touched = 0;
  db.transaction((tx) => {
    for (const id of ids) {
      const row = tx.select().from(items).where(eq(items.id, id)).get();
      if (!row) continue;
      tx.update(items)
        .set({ status: "rejected", rejectedReason: reason })
        .where(eq(items.id, id))
        .run();
      tx.insert(auditLog)
        .values({
          id: newAuditId(),
          action: "reject",
          actorKind: "admin",
          itemId: id,
          detail: JSON.stringify({ by: session.username, reason }),
          createdAt: now,
        })
        .run();
      touched += 1;
    }
  });

  revalidateAdmin();
  return { ok: true, message: `已驳回 ${touched} 条` };
}

export async function hideItemAction(formData: FormData): Promise<void> {
  const session = await requireAdmin();
  const ids = readIds(formData);
  const db = getDb();
  for (const id of ids) {
    const row = db.select().from(items).where(eq(items.id, id)).get();
    if (!row) continue;
    db.update(items).set({ status: "hidden" }).where(eq(items.id, id)).run();
    appendAudit({
      action: "hide",
      actorKind: "admin",
      itemId: id,
      detail: JSON.stringify({ by: session.username, from: row.status }),
    });
  }
  revalidateAdmin();
}

export async function restoreItemAction(formData: FormData): Promise<void> {
  const session = await requireAdmin();
  const ids = readIds(formData);
  const now = Date.now();
  const db = getDb();
  for (const id of ids) {
    const row = db.select().from(items).where(eq(items.id, id)).get();
    if (!row) continue;
    // Hard delete removed the bytes; restoring would only put a broken tile back on the wall.
    if (!existsSync(storage.originalPath(row.storageKey, row.ext))) {
      appendAudit({
        action: "restore_skipped",
        actorKind: "admin",
        itemId: id,
        detail: JSON.stringify({ by: session.username, reason: "blob_missing" }),
      });
      continue;
    }
    db.update(items)
      .set({
        status: "approved",
        deletedAt: null,
        approvedAt: now,
        approvedBy: session.username,
        rejectedReason: null,
      })
      .where(eq(items.id, id))
      .run();
    appendAudit({
      action: "restore",
      actorKind: "admin",
      itemId: id,
      detail: JSON.stringify({ by: session.username, from: row.status, wasDeleted: row.deletedAt !== null }),
    });
  }
  revalidateAdmin();
}

/** Staff rename: bypasses the visitor request flow, still leaves an audit line. */
export async function adminRenameVisitorAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireAdmin();
  const visitorId = String(formData.get("visitorId") ?? "");
  const name = normalizeName(String(formData.get("name") ?? ""));
  if (name.length < 1) return { ok: false, message: "名字不能为空" };
  const db = getDb();
  const row = db.select().from(visitors).where(eq(visitors.id, visitorId)).get();
  if (!row) return { ok: false, message: "找不到这个访客" };

  const clash = db.select().from(visitors).where(eq(visitors.name, name)).get();
  if (clash && clash.id !== visitorId) return { ok: false, message: "这个名字已经有人在用" };

  db.update(visitors).set({ name, pendingName: null }).where(eq(visitors.id, visitorId)).run();
  db.update(nameRequests)
    .set({ status: "approved", decidedAt: Date.now(), decidedBy: session.username })
    .where(and(eq(nameRequests.visitorId, visitorId), eq(nameRequests.status, "pending")))
    .run();
  appendAudit({
    action: "visitor_rename",
    actorKind: "admin",
    detail: JSON.stringify({ by: session.username, visitorId, from: row.name, to: name }),
  });
  revalidateAdmin();
  return { ok: true, message: `已改名为「${name}」` };
}

export async function deleteGameScoreAction(formData: FormData): Promise<void> {
  const session = await requireAdmin();
  const visitorId = String(formData.get("visitorId") ?? "");
  const scoreId = String(formData.get("scoreId") ?? "");
  if (!/^vis_[a-z0-9]{12}$/.test(visitorId) || !/^[a-f0-9-]{36}$/.test(scoreId)) return;
  const { ipHash, ua } = await clientMeta();
  getDb().transaction((db) => {
    const [row] = db.delete(gameScores)
      .where(and(eq(gameScores.id, scoreId), eq(gameScores.visitorId, visitorId))).returning().all();
    if (!row) return;
    db.insert(auditLog).values({
      id: newAuditId(), action: "game_score_deleted", actorKind: "admin", ipHash, ua, createdAt: Date.now(),
      detail: JSON.stringify({ by: session.username, visitorId, scoreId, game: row.game, score: row.score }),
    }).run();
  });
  revalidatePath(`/admin/visitors/${visitorId}/scores`);
  revalidatePath("/admin/audit");
  revalidatePath("/play");
  revalidatePath("/play/[game]", "page");
}

/** Removing an identity cascades to its likes and comments; the audit keeps the record. */
export async function deleteVisitorAction(visitorId: string): Promise<ActionState> {
  const session = await requireAdmin();
  const db = getDb();
  const row = db.select().from(visitors).where(eq(visitors.id, visitorId)).get();
  if (!row) return { ok: false, message: "找不到这个访客" };
  const likesBefore = db.select().from(likes).where(eq(likes.visitorId, visitorId)).all().length;
  const commentsBefore = db.select().from(comments).where(eq(comments.visitorId, visitorId)).all().length;
  db.delete(visitors).where(eq(visitors.id, visitorId)).run();
  appendAudit({
    action: "visitor_delete",
    actorKind: "admin",
    detail: JSON.stringify({ by: session.username, visitorId, name: row.name, likes: likesBefore, comments: commentsBefore }),
  });
  revalidateAdmin();
  return { ok: true, message: `已删除「${row.name}」及其 ${likesBefore} 个赞、${commentsBefore} 条评论` };
}

/**
 * Saves edited display titles in one shot. Empty means "fall back to the file name".
 * Only rows whose title actually changed are written and audited.
 */
export async function saveItemTitlesAction(
  entries: { id: string; title: string }[],
): Promise<ActionState> {
  const session = await requireAdmin();
  const db = getDb();
  const now = Date.now();
  let changed = 0;
  db.transaction((tx) => {
    for (const entry of entries.slice(0, 400)) {
      const next =
        entry.title.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, 80) || null;
      const row = tx.select().from(items).where(eq(items.id, entry.id)).get();
      if (!row) continue;
      if ((row.title ?? null) === next) continue;
      tx.update(items).set({ title: next }).where(eq(items.id, entry.id)).run();
      tx.insert(auditLog)
        .values({
          id: newAuditId(),
          action: "rename",
          actorKind: "admin",
          itemId: entry.id,
          detail: JSON.stringify({ by: session.username, from: row.title, to: next }),
          createdAt: now,
        })
        .run();
      changed += 1;
    }
  });
  if (changed > 0) revalidateAdmin();
  return { ok: true, message: changed === 0 ? "没有改动" : `已保存 ${changed} 处` };
}

/** Soft delete in the row, hard delete on disk, one audit line per item. */
export async function deleteItemAction(formData: FormData): Promise<void> {
  const session = await requireAdmin();
  const ids = readIds(formData);
  const { ipHash, ua } = await clientMeta();
  const now = Date.now();
  const db = getDb();
  for (const id of ids) {
    const row = db.select().from(items).where(eq(items.id, id)).get();
    if (!row) continue;
    db.update(items)
      .set({ deletedAt: now, status: "hidden" })
      .where(eq(items.id, id))
      .run();
    await storage.removeItem(row.storageKey, row.ext);
    appendAudit({
      action: "delete",
      actorKind: "admin",
      itemId: id,
      ipHash,
      ua,
      detail: JSON.stringify({
        by: session.username,
        storageKey: row.storageKey,
        ext: row.ext,
        originalName: row.originalName,
        bytes: row.bytes,
      }),
    });
  }
  revalidateAdmin();
}
export async function saveHomeCoversAction(ids: string[]): Promise<NonNullable<ActionState>> {
  const session = await requireAdmin();
  if (!Array.isArray(ids) || ids.length > MAX_HOME_COVERS ||
      ids.some((id) => typeof id !== "string" || !id || id.length > 128) || new Set(ids).size !== ids.length) {
    return { ok: false, message: "开幕展最多收录 6 件，作品不可重复" };
  }
  const { ipHash, ua } = await clientMeta();
  const saved = getDb().transaction((tx) => {
    if (ids.length) {
      const valid = tx.select({ id: items.id }).from(items)
        .where(and(inArray(items.id, ids), eq(items.status, "approved"), isNull(items.deletedAt))).all();
      if (valid.length !== ids.length) return false;
    }
    const previous = getCoverItemIds();
    const value = JSON.stringify(ids);
    tx.insert(settings).values({ key: HOME_COVERS_SETTING_KEY, value })
      .onConflictDoUpdate({ target: settings.key, set: { value } }).run();
    tx.insert(auditLog).values({
      id: newAuditId(), action: "home_covers_updated", actorKind: "admin",
      ipHash, ua, detail: JSON.stringify({ by: session.username, previous, ids }), createdAt: Date.now(),
    }).run();
    return true;
  });
  if (!saved) return { ok: false, message: "有作品已下架，请移除后重试" };
  revalidateAdmin();
  return { ok: true, message: "开幕展已保存" };
}
