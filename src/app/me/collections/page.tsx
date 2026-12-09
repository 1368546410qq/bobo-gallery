import type { Metadata } from "next";
import Link from "next/link";
import { listOwnedCollections } from "@/lib/query";
import { getVisitor } from "@/lib/visitor";
import { BarSep, TopBar } from "@/components/site/TopBar";
import { formatDate } from "@/components/wall/format";
import { CreateCollectionForm } from "@/components/collection/CreateCollectionForm";
import {
  OwnedCollectionList,
  type OwnedCollectionView,
} from "@/components/collection/OwnedCollectionList";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "我的合集" };

export default async function MyCollectionsPage() {
  const visitor = await getVisitor();
  const views: OwnedCollectionView[] = visitor
    ? listOwnedCollections(visitor.id).map((row) => ({
        id: row.id,
        slug: row.slug,
        title: row.title,
        description: row.description,
        isPublished: row.isPublished,
        pendingReview: row.pendingReview,
        rejectedReason: row.rejectedReason,
        itemCount: row.itemCount,
        // Formatted once on the server so server HTML and hydration agree.
        createdLabel: formatDate(row.createdAt),
      }))
    : [];
  const published = views.filter((view) => view.isPublished).length;

  return (
    <div className="min-h-dvh">
      <TopBar>
        <Link href="/" className="shrink-0 font-mono-label text-[10px] text-bone-dim hover:text-bone">
          ← 墙面
        </Link>
        <BarSep />
        <span className="shrink-0 font-serif text-[13px] tracking-[0.14em] text-bone">波波陈列室</span>
        <BarSep />
        <span className="shrink-0 font-mono-label text-[10px] text-bone-dim">我的合集</span>
        {visitor ? (
          <span className="shrink-0 font-mono-label text-[10px] text-bone-dim" title="合集记在这个名字下">
            {visitor.name}
          </span>
        ) : null}
        {visitor ? (
          <>
            <BarSep />
            <span className="shrink-0 font-mono-label text-[10px] text-bone-dim tabular-nums">
              {views.length} 个 · 已发布 {published}
            </span>
          </>
        ) : null}
      </TopBar>

      {visitor === null ? (
        <main className="mx-auto max-w-[1500px] px-3 py-10 sm:px-6">
          <section className="mx-auto max-w-[30rem] border border-hair px-5 py-7 text-center">
            <p className="font-serif text-[16px] leading-snug tracking-[0.06em] text-bone">先回首页给自己起个名字</p>
            <p className="mt-2 text-[12px] leading-relaxed text-bone-dim">
              合集记在名字下面：起了名才能建，管理员也才知道是谁交上来的。
            </p>
            <Link
              href="/"
              className="mt-4 inline-block border border-bone-dim px-4 py-1.5 font-serif text-[12px] tracking-[0.08em] text-bone hover:bg-bone hover:text-ink"
            >
              回首页起个名字 →
            </Link>
          </section>
        </main>
      ) : (
        <main className="mx-auto max-w-[1500px] px-3 py-5 sm:px-6 lg:py-8">
          <div className="max-w-[54rem]">
            <h1 className="font-serif text-[18px] leading-snug tracking-[0.02em] text-bone">我的合集</h1>
            <p className="mt-1 font-mono-label text-[10px] leading-relaxed text-bone-dim/70">
              合集的公开地址是 /c/&lt;slug&gt;，只有管理员通过的才会真的打开。
            </p>

            <CreateCollectionForm />
            <OwnedCollectionList collections={views} />
          </div>
        </main>
      )}
    </div>
  );
}