"use server";

import { existsSync } from "node:fs";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createSession, destroySession, getSession, type AdminSession } from "./auth";
import { checkCredentials } from "./auth/admin";
import { getDb } from "./db/client";
import { auditLog, items } from "./db/schema";
import { newAuditId } from "./ids";
import { consume } from "./ratelimit";
import { storage } from "./storage";
import { ipHashFromHeaders } from "./upload-guard";

type ActionState = { ok: boolean; message: string } | null;

const LOGIN_ATTEMPT_LIMIT = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_BATCH = 200;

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

/** Bulk rename: sets the display title to prefix-NNN for every selected item, in order. */
export async function bulkRenameAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireAdmin();
  const ids = readIds(formData);
  if (ids.length === 0) return { ok: false, message: "先勾选要改名的条目" };
  const prefix = String(formData.get("prefix") ?? "").trim().slice(0, 40) || "作品";
  const rawStart = Number(formData.get("start") ?? "");
  const start = Number.isFinite(rawStart) && rawStart > 0 ? Math.trunc(rawStart) : 1;
  const db = getDb();
  const now = Date.now();
  let touched = 0;
  db.transaction((tx) => {
    ids.forEach((id, offset) => {
      const row = tx.select().from(items).where(eq(items.id, id)).get();
      if (!row) return;
      const title = `${prefix}-${String(start + offset).padStart(3, "0")}`;
      tx.update(items).set({ title }).where(eq(items.id, id)).run();
      tx.insert(auditLog)
        .values({
          id: newAuditId(),
          action: "rename",
          actorKind: "admin",
          itemId: id,
          detail: JSON.stringify({ by: session.username, from: row.title, to: title }),
          createdAt: now,
        })
        .run();
      touched += 1;
    });
  });
  revalidateAdmin();
  return { ok: true, message: `已改名 ${touched} 条` };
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
