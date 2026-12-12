import type { Metadata } from "next";
import Link from "next/link";
import { ITEM_KINDS, ITEM_STATUSES, type ItemKind, type ItemStatus } from "../../../../lib/db/schema";
import { listHomeCovers } from "../../../../lib/query";
import { ADMIN_PAGE_SIZE, countAdminItems, listAdminItems } from "../../_lib/admin-data";
import { STATUS_LABEL } from "../../_lib/format";
import { requireAdminPage } from "../../_lib/session";
import { OpeningExhibitionEditor } from "./opening-exhibition-editor";
import { ItemsTable } from "./items-table";

export const metadata: Metadata = { title: "全部条目" };

const chipClass = (active: boolean): string =>
  `border px-3 py-1 text-xs ${
    active ? "border-bone/60 text-bone" : "border-hair text-bone-dim hover:text-bone"
  }`;

function asStatus(raw: string | undefined): ItemStatus | null {
  if (!raw) return null;
  return ITEM_STATUSES.includes(raw as ItemStatus) ? (raw as ItemStatus) : null;
}

function asKind(raw: string | undefined): ItemKind | null {
  if (!raw) return null;
  return ITEM_KINDS.includes(raw as ItemKind) ? (raw as ItemKind) : null;
}

function filterHref(status: ItemStatus | null, kind: ItemKind | null, page = 1): string {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (kind) params.set("kind", kind);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/admin/items?${query}` : "/admin/items";
}

export default async function AdminItemsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; kind?: string; page?: string }>;
}) {
  await requireAdminPage();
  const params = await searchParams;
  const status = asStatus(params.status);
  const kind = asKind(params.kind);
  const total = countAdminItems({ status, kind });
  const pageCount = Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE));
  const requested = Number(params.page ?? "1");
  const page = Math.min(pageCount, Math.max(1, Number.isFinite(requested) ? Math.trunc(requested) : 1));
  const covers = listHomeCovers({}).map(({ id, title, originalName, thumb }) => ({ id, name: title ?? originalName, thumb }));
  const rows = listAdminItems({ status, kind, page });
  const from = total === 0 ? 0 : (page - 1) * ADMIN_PAGE_SIZE + 1;
  const to = (page - 1) * ADMIN_PAGE_SIZE + rows.length;

  return (
    <section className="space-y-6">
      <header className="space-y-1">
        <p className="font-mono-label text-[11px] uppercase tracking-[0.3em] text-bone-dim">
          Inventory
        </p>
        <h1 className="font-serif-cn text-2xl text-bone">全部条目</h1>
        <p className="text-sm text-bone-dim">
          共 {total} 条，当前第 {from}–{to} 条。隐藏后公开墙看不到；删除会同时清掉磁盘上的原图与派生图。
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <Link href={filterHref(null, kind)} className={chipClass(status === null)}>
          全部状态
        </Link>
        {ITEM_STATUSES.map((value) => (
          <Link key={value} href={filterHref(value, kind)} className={chipClass(status === value)}>
            {STATUS_LABEL[value]}
          </Link>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={filterHref(status, null)} className={chipClass(kind === null)}>
          全部类型
        </Link>
        {ITEM_KINDS.map((value) => (
          <Link key={value} href={filterHref(status, value)} className={chipClass(kind === value)}>
            {value}
          </Link>
        ))}
      </div>

      <OpeningExhibitionEditor initial={covers} />
      <ItemsTable rows={rows} coverIds={covers.map(({ id }) => id)} />

      {pageCount > 1 ? (
        <nav aria-label="分页" className="flex items-center gap-3 font-mono-label text-[11px] text-bone-dim">
          {page > 1 ? (
            <Link href={filterHref(status, kind, page - 1)} className="border border-hair px-3 py-1 hover:text-bone">
              ← 上一页
            </Link>
          ) : (
            <span className="border border-hair/50 px-3 py-1 opacity-40">← 上一页</span>
          )}
          <span>
            第 {page} / {pageCount} 页
          </span>
          {page < pageCount ? (
            <Link href={filterHref(status, kind, page + 1)} className="border border-hair px-3 py-1 hover:text-bone">
              下一页 →
            </Link>
          ) : (
            <span className="border border-hair/50 px-3 py-1 opacity-40">下一页 →</span>
          )}
        </nav>
      ) : null}
    </section>
  );
}
