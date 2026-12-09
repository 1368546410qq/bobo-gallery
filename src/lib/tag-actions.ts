"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminPage } from "../app/admin/_lib/session";
import { getDb } from "./db/client";
import { itemTags, items, tags } from "./db/schema";
import { newTagId } from "./ids";

const MAX_TITLE = 120;
const MAX_TAG_NAME = 24;
const MAX_TAG_SLUG = 40;
const ITEMS_PATH = "/admin/items";

function readText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

/** Same rules as collection slugs: letters/digits of any script survive, the rest collapses to dashes. */
function tagSlug(raw: string): string {
  const slug = raw
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\s_]+/gu, "-")
    .replace(/[^\p{L}\p{N}-]+/gu, "")
    .replace(/-{2,}/g, "-")
    .slice(0, MAX_TAG_SLUG)
    .replace(/^-+|-+$/g, "");
  return slug.length > 0 ? slug : "tag";
}

function revalidateItem(itemId: string): void {
  revalidatePath("/");
  revalidatePath(ITEMS_PATH);
  revalidatePath(`${ITEMS_PATH}/${itemId}`);
  revalidatePath(`/item/${itemId}`);
}

function backToItem(itemId: string, message: string, tone: "ok" | "error"): never {
  const suffix = `?tone=${tone}&notice=${encodeURIComponent(message)}`;
  redirect(itemId ? `${ITEMS_PATH}/${itemId}${suffix}` : `${ITEMS_PATH}${suffix}`);
}

function liveItem(itemId: string) {
  return getDb().select().from(items).where(eq(items.id, itemId)).get();
}

/** Tags are shared: reuse the row with the same name, otherwise create one with a free slug. */
function ensureTagId(name: string): string {
  const db = getDb();
  const named = db.select().from(tags).where(eq(tags.name, name)).get();
  if (named) return named.id;

  const base = tagSlug(name);
  let candidate = base;
  let suffix = 2;
  while (db.select({ id: tags.id }).from(tags).where(eq(tags.slug, candidate)).get()) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }

  const id = newTagId();
  db.insert(tags).values({ id, name, slug: candidate }).run();
  return id;
}

export async function updateItemTitleAction(formData: FormData): Promise<void> {
  await requireAdminPage();
  const itemId = readText(formData, "itemId");
  const item = liveItem(itemId);
  if (!item) backToItem("", "条目不存在", "error");

  const raw = readText(formData, "title").slice(0, MAX_TITLE);
  const title = raw.length > 0 ? raw : null;
  getDb().update(items).set({ title }).where(eq(items.id, item.id)).run();

  revalidateItem(item.id);
  backToItem(
    item.id,
    title ? `标题已改为「${title}」` : "标题已清空，公开页回落到文件名",
    "ok",
  );
}

export async function addItemTagAction(formData: FormData): Promise<void> {
  await requireAdminPage();
  const itemId = readText(formData, "itemId");
  const item = liveItem(itemId);
  if (!item) backToItem("", "条目不存在", "error");

  const name = readText(formData, "tagName").replace(/\s+/g, " ").slice(0, MAX_TAG_NAME);
  if (!name) backToItem(item.id, "标签名不能为空", "error");

  const db = getDb();
  const tagId = ensureTagId(name);
  const linked = db
    .select({ tagId: itemTags.tagId })
    .from(itemTags)
    .where(and(eq(itemTags.itemId, item.id), eq(itemTags.tagId, tagId)))
    .get();
  if (!linked) db.insert(itemTags).values({ itemId: item.id, tagId }).run();

  revalidateItem(item.id);
  backToItem(item.id, `已加上标签「${name}」`, "ok");
}

export async function removeItemTagAction(formData: FormData): Promise<void> {
  await requireAdminPage();
  const itemId = readText(formData, "itemId");
  const tagId = readText(formData, "tagId");
  const item = liveItem(itemId);
  if (!item) backToItem("", "条目不存在", "error");

  const db = getDb();
  const named = db.select().from(tags).where(eq(tags.id, tagId)).get();
  db.delete(itemTags)
    .where(and(eq(itemTags.itemId, item.id), eq(itemTags.tagId, tagId)))
    .run();

  revalidateItem(item.id);
  backToItem(item.id, named ? `已移出标签「${named.name}」` : "标签已移出", "ok");
}