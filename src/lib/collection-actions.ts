"use server";

import { and, asc, eq, max } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminPage } from "../app/admin/_lib/session";
import { getDb } from "./db/client";
import { collectionItems, collections, items } from "./db/schema";
import { newCollectionId } from "./ids";

const MAX_TITLE = 80;
const MAX_DESCRIPTION = 400;
const MAX_SLUG = 60;
const SORT_LIMIT = 9999;
const COLLECTIONS_PATH = "/admin/collections";

function readText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function readSort(formData: FormData, key: string): number {
  const value = Number.parseInt(readText(formData, key), 10);
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.max(value, -SORT_LIMIT), SORT_LIMIT);
}

function readChecked(formData: FormData, key: string): boolean {
  const value = formData.get(key);
  return value === "on" || value === "true" || value === "1";
}

/**
 * Lowercase and dash-join, keeping letters and digits of any script so a Chinese title
 * still yields a readable, unquoted-URL-friendly slug instead of an empty string.
 */
function slugify(raw: string): string {
  const slug = raw
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\s_]+/gu, "-")
    .replace(/[^\p{L}\p{N}-]+/gu, "")
    .replace(/-{2,}/g, "-")
    .slice(0, MAX_SLUG)
    .replace(/^-+|-+$/g, "");
  return slug.length > 0 ? slug : "collection";
}

/** Collections share one slug namespace, so a collision gets a growing -2, -3 suffix. */
function uniqueSlug(base: string, excludeId?: string): string {
  const db = getDb();
  let candidate = base;
  let suffix = 2;
  for (;;) {
    const taken = db
      .select({ id: collections.id })
      .from(collections)
      .where(eq(collections.slug, candidate))
      .get();
    if (!taken || taken.id === excludeId) return candidate;
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
}

function revalidatePublic(slugs: readonly (string | null | undefined)[]): void {
  revalidatePath(COLLECTIONS_PATH);
  revalidatePath("/");
  for (const slug of slugs) {
    if (slug) revalidatePath(`/c/${slug}`);
  }
}

/** Unpublished collections must leave the public wall too, hence the "/" revalidation. */
function backTo(message: string, tone: "ok" | "error"): never {
  redirect(`${COLLECTIONS_PATH}?tone=${tone}&notice=${encodeURIComponent(message)}`);
}

function approvedItemId(raw: string): string | null {
  if (!raw) return null;
  const row = getDb().select().from(items).where(eq(items.id, raw)).get();
  if (!row || row.status !== "approved" || row.deletedAt !== null) return null;
  return row.id;
}

function collectionBySlugOrId(id: string) {
  return getDb().select().from(collections).where(eq(collections.id, id)).get();
}

export async function createCollectionAction(formData: FormData): Promise<void> {
  await requireAdminPage();
  const title = readText(formData, "title").slice(0, MAX_TITLE);
  if (!title) backTo("合集标题不能为空", "error");

  const description = readText(formData, "description").slice(0, MAX_DESCRIPTION);
  const slug = uniqueSlug(slugify(readText(formData, "slug") || title));
  getDb()
    .insert(collections)
    .values({
      id: newCollectionId(),
      slug,
      title,
      description: description.length > 0 ? description : null,
      coverItemId: null,
      sortIndex: readSort(formData, "sortIndex"),
      isPublished: readChecked(formData, "isPublished"),
      createdAt: Date.now(),
    })
    .run();

  revalidatePublic([slug]);
  backTo(`已新建合集「${title}」，公开路径 /c/${slug}`, "ok");
}

export async function updateCollectionAction(formData: FormData): Promise<void> {
  await requireAdminPage();
  const id = readText(formData, "collectionId");
  const existing = collectionBySlugOrId(id);
  if (!existing) backTo("合集不存在，可能已被删除", "error");

  const title = readText(formData, "title").slice(0, MAX_TITLE);
  if (!title) backTo("合集标题不能为空", "error");

  const description = readText(formData, "description").slice(0, MAX_DESCRIPTION);
  const slug = uniqueSlug(slugify(readText(formData, "slug") || title), existing.id);
  const coverItemId = approvedItemId(readText(formData, "coverItemId"));

  getDb()
    .update(collections)
    .set({
      title,
      slug,
      description: description.length > 0 ? description : null,
      coverItemId,
      sortIndex: readSort(formData, "sortIndex"),
      isPublished: readChecked(formData, "isPublished"),
    })
    .where(eq(collections.id, existing.id))
    .run();

  revalidatePublic([existing.slug, slug]);
  const renamed = slug !== existing.slug ? `，路径已改为 /c/${slug}` : "";
  backTo(`已保存「${title}」${renamed}`, "ok");
}

export async function deleteCollectionAction(formData: FormData): Promise<void> {
  await requireAdminPage();
  const id = readText(formData, "collectionId");
  const existing = collectionBySlugOrId(id);
  if (!existing) backTo("合集不存在，可能已被删除", "error");

  const db = getDb();
  db.transaction((tx) => {
    tx.delete(collectionItems).where(eq(collectionItems.collectionId, existing.id)).run();
    tx.delete(collections).where(eq(collections.id, existing.id)).run();
  });

  revalidatePublic([existing.slug]);
  backTo(`已删除合集「${existing.title}」`, "ok");
}

function orderedMemberIds(collectionId: string): string[] {
  return getDb()
    .select({ itemId: collectionItems.itemId })
    .from(collectionItems)
    .where(eq(collectionItems.collectionId, collectionId))
    .orderBy(asc(collectionItems.sortIndex), asc(collectionItems.itemId))
    .all()
    .map((row) => row.itemId);
}

/** Rewrite the whole run of indexes so sorting never drifts into 0,1,5,9. */
function rewriteOrder(collectionId: string, orderedIds: readonly string[]): void {
  const db = getDb();
  db.transaction((tx) => {
    orderedIds.forEach((itemId, index) => {
      tx.update(collectionItems)
        .set({ sortIndex: index })
        .where(
          and(eq(collectionItems.collectionId, collectionId), eq(collectionItems.itemId, itemId)),
        )
        .run();
    });
  });
}

export async function addCollectionItemAction(formData: FormData): Promise<void> {
  await requireAdminPage();
  const collectionId = readText(formData, "collectionId");
  const itemId = readText(formData, "itemId");
  const db = getDb();
  const collection = collectionBySlugOrId(collectionId);
  const item = db.select().from(items).where(eq(items.id, itemId)).get();
  if (!collection) backTo("合集不存在，可能已被删除", "error");
  if (!item) backTo("藏品不存在", "error");

  const already = db
    .select({ itemId: collectionItems.itemId })
    .from(collectionItems)
    .where(and(eq(collectionItems.collectionId, collectionId), eq(collectionItems.itemId, itemId)))
    .get();
  if (already) {
    revalidatePublic([collection.slug]);
    return;
  }

  const highest = db
    .select({ value: max(collectionItems.sortIndex) })
    .from(collectionItems)
    .where(eq(collectionItems.collectionId, collectionId))
    .get();
  db.insert(collectionItems)
    .values({ collectionId, itemId, sortIndex: (highest?.value ?? -1) + 1 })
    .run();

  revalidatePublic([collection.slug]);
}

export async function removeCollectionItemAction(formData: FormData): Promise<void> {
  await requireAdminPage();
  const collectionId = readText(formData, "collectionId");
  const itemId = readText(formData, "itemId");
  const collection = collectionBySlugOrId(collectionId);
  if (!collection) backTo("合集不存在，可能已被删除", "error");

  getDb()
    .delete(collectionItems)
    .where(and(eq(collectionItems.collectionId, collectionId), eq(collectionItems.itemId, itemId)))
    .run();
  rewriteOrder(collectionId, orderedMemberIds(collectionId));

  revalidatePublic([collection.slug]);
}

export async function moveCollectionItemAction(formData: FormData): Promise<void> {
  await requireAdminPage();
  const collectionId = readText(formData, "collectionId");
  const itemId = readText(formData, "itemId");
  const direction = readText(formData, "direction");
  const collection = collectionBySlugOrId(collectionId);
  if (!collection) backTo("合集不存在，可能已被删除", "error");

  const order = orderedMemberIds(collectionId);
  const from = order.indexOf(itemId);
  const to = direction === "up" ? from - 1 : from + 1;
  if (from === -1 || to < 0 || to >= order.length) {
    revalidatePublic([collection.slug]);
    return;
  }

  const swapped = [...order];
  const moved = swapped[from];
  swapped[from] = swapped[to];
  swapped[to] = moved;
  rewriteOrder(collectionId, swapped);

  revalidatePublic([collection.slug]);
}