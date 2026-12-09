"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getSession } from "./auth";
import { getDb } from "./db/client";
import { comments, itemTags, items, likes, nameRequests, settings, tags, visitors } from "./db/schema";
import { newCommentId, newNameRequestId, newTagId } from "./ids";
import { consume } from "./ratelimit";
import { COVER_SETTING_KEY } from "./query";
import { ipHashFromHeaders } from "./upload-guard";
import { claimName, getVisitor, nameTaken, normalizeName, type Visitor } from "./visitor";

export type ActionState = {
  ok: boolean;
  message: string;
  /** True when the visitor must pick a name before this action can work. */
  needsName?: boolean;
};

const COMMENT_MAX = 500;
const TAG_MAX = 20;

function fail(message: string, needsName = false): ActionState {
  return { ok: false, message, ...(needsName ? { needsName: true } : {}) };
}

async function callerIpHash(): Promise<string> {
  return ipHashFromHeaders(await headers());
}

/** Resolves the visitor, or reports that a name is required. */
async function requireVisitor(): Promise<{ visitor: Visitor } | { state: ActionState }> {
  const visitor = await getVisitor();
  if (!visitor) return { state: fail("先给自己起个名字，才能点赞、评论和打标签", true) };
  return { visitor };
}

function revalidateItemSurfaces(itemId?: string): void {
  revalidatePath("/");
  if (itemId) revalidatePath(`/item/${itemId}`);
}

export async function claimNameAction(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const name = normalizeName(String(formData.get("name") ?? ""));
  const attempt = consume("claim", 20, 10 * 60 * 1000);
  if (!attempt.allowed) return fail("起名太频繁了，歇一会儿再试");
  const result = await claimName(name, await callerIpHash());
  if (!result.ok) return fail(result.reason);
  return { ok: true, message: `好，以后就叫你「${result.visitor.name}」` };
}

export async function requestRenameAction(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const gate = await requireVisitor();
  if ("state" in gate) return gate.state;
  const { visitor } = gate;
  const next = normalizeName(String(formData.get("name") ?? ""));
  if (next.length < 1) return fail("名字不能为空");
  if (next === visitor.name) return fail("这就是你现在用的名字");
  if (visitor.pendingName) return fail(`已经有一个改名申请在等审核了：「${visitor.pendingName}」`);
  if (nameTaken(next, visitor.id)) return fail("这个名字已经有人在用了，换一个");

  const attempt = consume(`rename:${visitor.id}`, 3, 24 * 60 * 60 * 1000);
  if (!attempt.allowed) return fail("一天最多申请 3 次改名");

  const now = Date.now();
  const db = getDb();
  db.insert(nameRequests)
    .values({
      id: newNameRequestId(),
      visitorId: visitor.id,
      fromName: visitor.name,
      toName: next,
      status: "pending",
      createdAt: now,
    })
    .run();
  db.update(visitors).set({ pendingName: next }).where(eq(visitors.id, visitor.id)).run();
  return { ok: true, message: "改名申请已提交，管理员通过后生效；在那之前你还是用旧名字" };
}

export async function toggleLikeAction(itemId: string): Promise<ActionState> {
  const gate = await requireVisitor();
  if ("state" in gate) return gate.state;
  const { visitor } = gate;
  const db = getDb();
  const existing = db
    .select()
    .from(likes)
    .where(and(eq(likes.itemId, itemId), eq(likes.visitorId, visitor.id)))
    .get();
  if (existing) {
    db.delete(likes).where(and(eq(likes.itemId, itemId), eq(likes.visitorId, visitor.id))).run();
  } else {
    const attempt = consume(`like:${visitor.id}`, 120, 60 * 60 * 1000);
    if (!attempt.allowed) return fail("点赞太频繁了，歇一会儿");
    db.insert(likes).values({ itemId, visitorId: visitor.id, createdAt: Date.now() }).run();
  }
  revalidateItemSurfaces(itemId);
  return { ok: true, message: existing ? "已取消赞" : "已赞" };
}

export async function addCommentAction(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const gate = await requireVisitor();
  if ("state" in gate) return gate.state;
  const { visitor } = gate;
  const itemId = String(formData.get("itemId") ?? "");
  const body = String(formData.get("body") ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim();
  if (!itemId) return fail("找不到这张图");
  if (body.length < 1) return fail("写点什么再发");
  if (body.length > COMMENT_MAX) return fail(`评论最多 ${COMMENT_MAX} 个字`);

  const target = getDb().select({ id: items.id }).from(items).where(eq(items.id, itemId)).get();
  if (!target) return fail("找不到这张图");

  // Chosen policy: comments are public immediately, protected by rate limiting and admin deletion.
  const attempt = consume(`comment:${visitor.id}`, 3, 60 * 1000);
  if (!attempt.allowed) return fail("一分钟最多发 3 条，缓一缓");

  const now = Date.now();
  getDb()
    .insert(comments)
    .values({ id: newCommentId(), itemId, visitorId: visitor.id, body, createdAt: now })
    .run();
  getDb().update(visitors).set({ lastSeenAt: now }).where(eq(visitors.id, visitor.id)).run();
  revalidateItemSurfaces(itemId);
  return { ok: true, message: "已发出" };
}

/** Public tags are unmoderated by request; rate limits and admin removal are the guard rails. */
export async function addTagAction(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const gate = await requireVisitor();
  if ("state" in gate) return gate.state;
  const { visitor } = gate;
  const itemId = String(formData.get("itemId") ?? "");
  const raw = normalizeName(String(formData.get("tag") ?? "")).replace(/^#/, "");
  if (!itemId) return fail("找不到这张图");
  if (raw.length < 1) return fail("标签不能为空");
  if (raw.length > TAG_MAX) return fail(`标签最多 ${TAG_MAX} 个字`);

  const attempt = consume(`tag:${visitor.id}`, 20, 10 * 60 * 1000);
  if (!attempt.allowed) return fail("打标签太频繁了，歇一会儿");

  const db = getDb();
  const existing = db
    .select()
    .from(itemTags)
    .innerJoin(tags, eq(tags.id, itemTags.tagId))
    .where(and(eq(itemTags.itemId, itemId), eq(tags.name, raw)))
    .get();
  if (existing) return fail("这张图已经有这个标签了");

  const count = db.select().from(itemTags).where(eq(itemTags.itemId, itemId)).all().length;
  if (count >= 12) return fail("这张图的标签已经够多了");

  let tag = db.select().from(tags).where(eq(tags.name, raw)).get();
  if (!tag) {
    tag = { id: newTagId(), name: raw, slug: raw };
    db.insert(tags).values(tag).run();
  }
  db.insert(itemTags).values({ itemId, tagId: tag.id }).onConflictDoNothing().run();
  revalidateItemSurfaces(itemId);
  return { ok: true, message: `已加上标签「${raw}」` };
}

export async function removeTagAction(itemId: string, slug: string): Promise<ActionState> {
  const session = await getSession();
  if (!session) return fail("只有管理员能删标签");
  const db = getDb();
  const tag = db.select().from(tags).where(eq(tags.slug, slug)).get();
  if (!tag) return fail("标签不存在");
  db.delete(itemTags).where(and(eq(itemTags.itemId, itemId), eq(itemTags.tagId, tag.id))).run();
  revalidateItemSurfaces(itemId);
  return { ok: true, message: `已移除标签「${tag.name}」` };
}

export async function deleteCommentAction(commentId: string): Promise<ActionState> {
  const session = await getSession();
  if (!session) return fail("只有管理员能删评论");
  const db = getDb();
  const row = db.select().from(comments).where(eq(comments.id, commentId)).get();
  if (!row) return fail("评论不存在");
  db.update(comments)
    .set({ deletedAt: Date.now(), deletedBy: session.username })
    .where(eq(comments.id, commentId))
    .run();
  revalidateItemSurfaces(row.itemId);
  return { ok: true, message: "已删除该评论" };
}

export async function approveNameRequestAction(requestId: string): Promise<ActionState> {
  const session = await getSession();
  if (!session) return fail("只有管理员能审核改名");
  const db = getDb();
  const request = db.select().from(nameRequests).where(eq(nameRequests.id, requestId)).get();
  if (!request || request.status !== "pending") return fail("这条申请已经处理过了");
  if (nameTaken(request.toName, request.visitorId)) return fail("这个名字已经被别人占了，只能驳回");
  const now = Date.now();
  db.transaction((tx) => {
    tx.update(visitors).set({ name: request.toName, pendingName: null }).where(eq(visitors.id, request.visitorId)).run();
    tx.update(nameRequests).set({ status: "approved", decidedAt: now, decidedBy: session.username }).where(eq(nameRequests.id, requestId)).run();
  });
  revalidatePath("/admin/names");
  revalidatePath("/");
  return { ok: true, message: `已改成「${request.toName}」` };
}

export async function rejectNameRequestAction(requestId: string): Promise<ActionState> {
  const session = await getSession();
  if (!session) return fail("只有管理员能审核改名");
  const db = getDb();
  const request = db.select().from(nameRequests).where(eq(nameRequests.id, requestId)).get();
  if (!request || request.status !== "pending") return fail("这条申请已经处理过了");
  const now = Date.now();
  db.transaction((tx) => {
    tx.update(visitors).set({ pendingName: null }).where(eq(visitors.id, request.visitorId)).run();
    tx.update(nameRequests).set({ status: "rejected", decidedAt: now, decidedBy: session.username }).where(eq(nameRequests.id, requestId)).run();
  });
  revalidatePath("/admin/names");
  return { ok: true, message: "已驳回" };
}

export async function setCoverAction(itemId: string): Promise<ActionState> {
  const session = await getSession();
  if (!session) return fail("只有管理员能指定封面");
  const target = getDb()
    .select({ id: items.id, status: items.status, deletedAt: items.deletedAt })
    .from(items)
    .where(eq(items.id, itemId))
    .get();
  if (!target) return fail("找不到这张图");
  // A pending or deleted item is invisible on the public wall, so it can never lead it.
  if (target.status !== "approved" || target.deletedAt !== null) {
    return fail("只有已上架的藏品才能当封面");
  }
  getDb().insert(settings).values({ key: COVER_SETTING_KEY, value: itemId })
    .onConflictDoUpdate({ target: settings.key, set: { value: itemId } })
    .run();
  revalidatePath("/");
  return { ok: true, message: "已设为封面" };
}
