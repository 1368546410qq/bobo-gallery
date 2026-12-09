import type { Metadata } from "next";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "../../../../lib/db/client";
import { assets, collectionItems, collections, items } from "../../../../lib/db/schema";
import { countCollectionsAwaitingReview, listCollectionsAwaitingReview } from "../../../../lib/query";
import { adminMediaUrl } from "../../_lib/format";
import { requireAdminPage } from "../../_lib/session";
import { CollectionManager, type CollectionView, type ItemBrief } from "./collection-manager";
import { ReviewQueue } from "./review-queue";

export const metadata: Metadata = { title: "合集策展" };

/** Thumb URLs for a set of items, mirroring the admin moderation table. */
function thumbUrls(itemIds: readonly string[]): Map<string, string> {
  const urls = new Map<string, string>();
  if (itemIds.length === 0) return urls;
  const ids = [...new Set(itemIds)];
  const db = getDb();
  const storageKeys = new Map(
    db
      .select({ id: items.id, storageKey: items.storageKey })
      .from(items)
      .where(inArray(items.id, ids))
      .all()
      .map((row) => [row.id, row.storageKey] as const),
  );
  const thumbKeys = new Map<string, string>();
  for (const asset of db
    .select({ itemId: assets.itemId, role: assets.role, key: assets.key })
    .from(assets)
    .where(inArray(assets.itemId, ids))
    .all()) {
    if (asset.role === "thumb") thumbKeys.set(asset.itemId, asset.key);
  }
  for (const [id, storageKey] of storageKeys) {
    urls.set(id, adminMediaUrl(storageKey, thumbKeys.get(id) ?? "orig"));
  }
  return urls;
}

const labelOf = (row: { title: string | null; originalName: string }): string =>
  row.title && row.title.length > 0 ? row.title : row.originalName;

type PageProps = { searchParams: Promise<{ tone?: string; notice?: string }> };

export default async function AdminCollectionsPage({ searchParams }: PageProps) {
  await requireAdminPage();
  const params = await searchParams;
  const notice = params.notice ?? null;
  const noticeIsError = params.tone === "error";

  const awaitingReview = listCollectionsAwaitingReview();
  const awaitingCount = countCollectionsAwaitingReview();

  const db = getDb();
  const collectionRows = db
    .select()
    .from(collections)
    .orderBy(asc(collections.sortIndex), asc(collections.createdAt))
    .all();
  const memberRows = db
    .select({
      collectionId: collectionItems.collectionId,
      itemId: collectionItems.itemId,
      title: items.title,
      originalName: items.originalName,
    })
    .from(collectionItems)
    .innerJoin(items, eq(items.id, collectionItems.itemId))
    .orderBy(asc(collectionItems.sortIndex), asc(collectionItems.itemId))
    .all();
  const approvedRows = db
    .select({ id: items.id, title: items.title, originalName: items.originalName })
    .from(items)
    .where(and(eq(items.status, "approved"), isNull(items.deletedAt)))
    .orderBy(desc(items.createdAt))
    .all();

  const thumbs = thumbUrls([
    ...memberRows.map((row) => row.itemId),
    ...approvedRows.map((row) => row.id),
    ...collectionRows.map((row) => row.coverItemId).filter((value): value is string => value !== null),
  ]);

  const approved: ItemBrief[] = approvedRows.map((row) => ({
    id: row.id,
    label: labelOf(row),
    thumbUrl: thumbs.get(row.id) ?? "",
  }));

  const views: CollectionView[] = collectionRows.map((row) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    coverItemId: row.coverItemId,
    coverThumbUrl: row.coverItemId ? (thumbs.get(row.coverItemId) ?? null) : null,
    sortIndex: row.sortIndex,
    isPublished: row.isPublished,
    members: memberRows
      .filter((member) => member.collectionId === row.id)
      .map((member) => ({
        id: member.itemId,
        label: labelOf(member),
        thumbUrl: thumbs.get(member.itemId) ?? "",
      })),
  }));

  return (
    <section className="space-y-6">
      <header className="space-y-1">
        <p className="font-mono-label text-[11px] uppercase tracking-[0.3em] text-bone-dim">
          Curating
        </p>
        <h1 className="font-serif-cn text-2xl text-bone">合集策展</h1>
        <p className="text-sm text-bone-dim">
          只有已发布的合集才会出现在首页与 /c/&lt;slug&gt;。未发布的合集在公开站一律 404。
        </p>
      </header>

      {notice ? (
        <p
          role="status"
          className={`border px-4 py-2 text-sm ${
            noticeIsError ? "border-vermilion/50 text-vermilion" : "border-bone/30 text-bone"
          }`}
        >
          {notice}
        </p>
      ) : null}

      <ReviewQueue rows={awaitingReview} count={awaitingCount} />

      <CollectionManager collections={views} approved={approved} />
    </section>
  );
}