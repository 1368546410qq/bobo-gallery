import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "../../../../../lib/db/client";
import { assets, itemTags, items, tags } from "../../../../../lib/db/schema";
import { KIND_LABEL, STATUS_LABEL, adminMediaUrl, formatBytes, formatTime } from "../../../_lib/format";
import { requireAdminPage } from "../../../_lib/session";
import { ItemEditor } from "./item-editor";

export const metadata: Metadata = { title: "编辑藏品" };

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tone?: string; notice?: string }>;
};

export default async function AdminItemPage({ params, searchParams }: PageProps) {
  await requireAdminPage();
  const { id } = await params;
  const query = await searchParams;
  const notice = query.notice ?? null;
  const noticeIsError = query.tone === "error";

  const db = getDb();
  const row = db.select().from(items).where(eq(items.id, id)).get();
  if (!row) notFound();

  const thumb = db
    .select({ key: assets.key })
    .from(assets)
    .where(and(eq(assets.itemId, row.id), eq(assets.role, "thumb")))
    .get();
  const currentTags = db
    .select({ id: tags.id, name: tags.name, slug: tags.slug })
    .from(itemTags)
    .innerJoin(tags, eq(tags.id, itemTags.tagId))
    .where(eq(itemTags.itemId, row.id))
    .orderBy(asc(tags.name))
    .all();
  const suggestions = db.select({ id: tags.id, name: tags.name }).from(tags).orderBy(asc(tags.name)).all();

  return (
    <section className="space-y-6">
      <header className="space-y-2">
        <Link href="/admin/items" className="font-mono-label text-[11px] text-bone-dim hover:text-bone">
          ← 全部条目
        </Link>
        <h1 className="font-serif-cn text-2xl text-bone">编辑藏品</h1>
        <p className="text-xs text-bone-dim">
          标题与标签会立刻反映到公开墙、标签页与藏品详情页；条目状态仍需在「全部条目」里调整。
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

      <div className="flex flex-wrap gap-4 border border-hair p-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={adminMediaUrl(row.storageKey, thumb?.key ?? "orig")}
          alt={row.originalName}
          className="h-32 w-32 bg-ink object-contain"
        />
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs text-bone-dim">
          <dt className="font-mono-label uppercase tracking-widest">条目 ID</dt>
          <dd className="font-mono-label text-bone">{row.id}</dd>
          <dt className="font-mono-label uppercase tracking-widest">文件名</dt>
          <dd className="truncate text-bone" title={row.originalName}>
            {row.originalName}
          </dd>
          <dt className="font-mono-label uppercase tracking-widest">类型</dt>
          <dd>
            {KIND_LABEL[row.kind]} · {row.width}×{row.height} · {formatBytes(row.bytes)}
          </dd>
          <dt className="font-mono-label uppercase tracking-widest">状态</dt>
          <dd className={row.deletedAt ? "text-vermilion" : "text-bone"}>
            {row.deletedAt ? "已删除" : STATUS_LABEL[row.status]}
          </dd>
          <dt className="font-mono-label uppercase tracking-widest">上传时间</dt>
          <dd>{formatTime(row.createdAt)}</dd>
          <dt className="font-mono-label uppercase tracking-widest">公开页</dt>
          <dd>
            {row.status === "approved" && row.deletedAt === null ? (
              <Link href={`/item/${row.id}`} className="text-bone underline decoration-hair hover:decoration-bone">
                /item/{row.id}
              </Link>
            ) : (
              <span>未上架，公开页不可见</span>
            )}
          </dd>
        </dl>
      </div>

      <ItemEditor
        itemId={row.id}
        originalName={row.originalName}
        title={row.title}
        tags={currentTags}
        suggestions={suggestions}
      />
    </section>
  );
}