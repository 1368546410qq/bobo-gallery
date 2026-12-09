import type { Metadata } from "next";
import Link from "next/link";
import { ITEM_KINDS, ITEM_STATUSES, type ItemKind, type ItemStatus } from "../../../../lib/db/schema";
import { getCoverItemId } from "../../../../lib/query";
import { listAdminItems } from "../../_lib/admin-data";
import { STATUS_LABEL } from "../../_lib/format";
import { requireAdminPage } from "../../_lib/session";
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

function filterHref(status: ItemStatus | null, kind: ItemKind | null): string {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (kind) params.set("kind", kind);
  const query = params.toString();
  return query ? `/admin/items?${query}` : "/admin/items";
}

export default async function AdminItemsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; kind?: string }>;
}) {
  await requireAdminPage();
  const params = await searchParams;
  const status = asStatus(params.status);
  const kind = asKind(params.kind);
  const rows = listAdminItems({ status, kind });

  return (
    <section className="space-y-6">
      <header className="space-y-1">
        <p className="font-mono-label text-[11px] uppercase tracking-[0.3em] text-bone-dim">
          Inventory
        </p>
        <h1 className="font-serif-cn text-2xl text-bone">全部条目</h1>
        <p className="text-sm text-bone-dim">
          最新 200 条。隐藏后公开墙看不到；删除会同时清掉磁盘上的原图与派生图。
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

      <ItemsTable rows={rows} coverId={getCoverItemId()} />
    </section>
  );
}
