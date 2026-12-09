"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getSession } from "./auth";
import { getDb } from "./db/client";
import { collectionItems, collections, items, visitors } from "./db/schema";
import { newCollectionId } from "./ids";
import { consume } from "./ratelimit";
import { getVisitor, normalizeName, type Visitor } from "./visitor";
import type { ActionState } from "./social-actions";

const TITLE_MAX = 40;
const DESC_MAX = 200;
const ITEMS_PER_COLLECTION = 60;

function fail(message: string, needsName = false): ActionState {
  return { ok: false, message, ...(needsName ? { needsName: true } : {}) };
}

async function requireVisitor(): Promise<{ visitor: Visitor } | { state: ActionState }> {
  const visitor = await getVisitor();
  if (!visitor) return { state: fail("先给自己起个名字，才能建合集", true) };
  return { visitor };
}

/** Slugs stay readable; collisions get a numeric suffix rather than a random tail. */
function uniqueSlug(title: string): string {
  const base = title.replace(/[\\/#?&=]+/g, " ").replace(/\s+/g, "-").replace(/^-|-$/g, "") || "合集";
  const db = getDb();
  let candidate = base;
  let n = 2;
  while (db.select({ id: collections.id }).from(collections).where(eq(collections.slug, candidate)).get()) {
    candidate = `${base}-${n}`;
    n += 1;
  }
  return candidate;
}

function ownedCollection(collectionId: string, visitorId: string) {
  return getDb()
    .select()
    .from(collections)
    .where(and(eq(collections.id, collectionId), eq(collections.ownerVisitorId, visitorId)))
    .get();
}

function revalidateCollection(slug: string): void {
  revalidatePath("/");
  revalidatePath(`/c/${slug}`);
  revalidatePath("/me/collections");
  revalidatePath("/admin/collections");
}

/** A visitor pitch: created unpublished and queued, so nothing ships without an admin. */
export async function createOwnCollectionAction(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const gate = await requireVisitor();
  if ("state" in gate) return gate.state;
  const { visitor } = gate;
  const title = normalizeName(String(formData.get("title") ?? ""));
  const description = normalizeName(String(formData.get("description") ?? "")).slice(0, DESC_MAX) || null;
  if (title.length < 2) return fail("合集名至少 2 个字");

  const attempt = consume(`collection:${visitor.id}`, 3, 24 * 60 * 60 * 1000);
  if (!attempt.allowed) return fail("一天最多建 3 个合集");

  const db = getDb();
  const mine = db.select().from(collections).where(eq(collections.ownerVisitorId, visitor.id)).all();
  if (mine.length >= 10) return fail("你已经有 10 个合集了，先删掉不用的");

  db.insert(collections)
    .values({
      id: newCollectionId(),
      slug: uniqueSlug(title),
      title: title.slice(0, TITLE_MAX),
      description,
      sortIndex: 0,
      isPublished: false,
      pendingReview: true,
      ownerVisitorId: visitor.id,
      createdAt: Date.now(),
    })
    .run();
  revalidatePath("/me/collections");
  revalidatePath("/admin/collections");
  return { ok: true, message: `「${title}」已提交，管理员通过后就能公开` };
}

export async function updateOwnCollectionAction(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const gate = await requireVisitor();
  if ("state" in gate) return gate.state;
  const { visitor } = gate;
  const collectionId = String(formData.get("collectionId") ?? "");
  const row = ownedCollection(collectionId, visitor.id);
  if (!row) return fail("找不到这个合集");

  const title = normalizeName(String(formData.get("title") ?? ""));
  const description = normalizeName(String(formData.get("description") ?? "")).slice(0, DESC_MAX) || null;
  if (title.length < 2) return fail("合集名至少 2 个字");

  // The slug is deliberately left alone: links people already shared must keep working.
  getDb().update(collections).set({ title: title.slice(0, TITLE_MAX), description }).where(eq(collections.id, row.id)).run();
  revalidateCollection(row.slug);
  return { ok: true, message: "已保存" };
}

export async function addItemToOwnCollectionAction(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const gate = await requireVisitor();
  if ("state" in gate) return gate.state;
  const { visitor } = gate;
  const collectionId = String(formData.get("collectionId") ?? "");
  const itemId = String(formData.get("itemId") ?? "");
  const row = ownedCollection(collectionId, visitor.id);
  if (!row) return fail("找不到这个合集");

  const db = getDb();
  const live = db
    .select({ id: items.id })
    .from(items)
    .where(and(eq(items.id, itemId), eq(items.status, "approved"), isNull(items.deletedAt)))
    .get();
  if (!live) return fail("这张图不在陈列中，收不进来");

  const count = db.select().from(collectionItems).where(eq(collectionItems.collectionId, row.id)).all().length;
  if (count >= ITEMS_PER_COLLECTION) return fail(`一个合集最多 ${ITEMS_PER_COLLECTION} 件`);

  const exists = db
    .select()
    .from(collectionItems)
    .where(and(eq(collectionItems.collectionId, row.id), eq(collectionItems.itemId, itemId)))
    .get();
  if (exists) return fail("这件已经在合集里了");

  db.insert(collectionItems)
    .values({ collectionId: row.id, itemId, sortIndex: count })
    .onConflictDoNothing()
    .run();
  revalidateCollection(row.slug);
  return { ok: true, message: `已收进「${row.title}」` };
}

export async function removeItemFromOwnCollectionAction(collectionId: string, itemId: string): Promise<ActionState> {
  const gate = await requireVisitor();
  if ("state" in gate) return gate.state;
  const { visitor } = gate;
  const row = ownedCollection(collectionId, visitor.id);
  if (!row) return fail("找不到这个合集");
  getDb()
    .delete(collectionItems)
    .where(and(eq(collectionItems.collectionId, row.id), eq(collectionItems.itemId, itemId)))
    .run();
  revalidateCollection(row.slug);
  return { ok: true, message: "已移出" };
}

export async function deleteOwnCollectionAction(collectionId: string): Promise<ActionState> {
  const gate = await requireVisitor();
  if ("state" in gate) return gate.state;
  const { visitor } = gate;
  const row = ownedCollection(collectionId, visitor.id);
  if (!row) return fail("找不到这个合集");
  getDb().delete(collections).where(eq(collections.id, row.id)).run();
  revalidateCollection(row.slug);
  return { ok: true, message: `已删除「${row.title}」` };
}

export async function approveCollectionAction(collectionId: string): Promise<ActionState> {
  const session = await getSession();
  if (!session) return fail("只有管理员能审核合集");
  const db = getDb();
  const row = db.select().from(collections).where(eq(collections.id, collectionId)).get();
  if (!row) return fail("合集不存在");
  db.update(collections)
    .set({ isPublished: true, pendingReview: false, rejectedReason: null })
    .where(eq(collections.id, collectionId))
    .run();
  revalidateCollection(row.slug);
  return { ok: true, message: `已发布「${row.title}」` };
}

export async function rejectCollectionAction(collectionId: string, reason: string): Promise<ActionState> {
  const session = await getSession();
  if (!session) return fail("只有管理员能审核合集");
  const db = getDb();
  const row = db.select().from(collections).where(eq(collections.id, collectionId)).get();
  if (!row) return fail("合集不存在");
  const trimmed = normalizeName(reason).slice(0, 200);
  if (trimmed.length < 1) return fail("驳回要写个理由");
  db.update(collections)
    .set({ isPublished: false, pendingReview: false, rejectedReason: trimmed })
    .where(eq(collections.id, collectionId))
    .run();
  revalidateCollection(row.slug);
  return { ok: true, message: `已驳回「${row.title}」` };
}
