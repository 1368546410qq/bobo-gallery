import Link from "next/link";
import { getSession } from "@/lib/auth";
import { countPublicItems, listPublicTags, listPublishedCollections, listWall } from "@/lib/query";
import { BarSep, TopBar } from "@/components/site/TopBar";
import { EmptyState } from "@/components/site/EmptyState";
import { Wall } from "@/components/wall/Wall";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ tag?: string | string[] | undefined }>;

function firstValue(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value && value.length > 0 ? value : null;
}

export default async function HomePage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const tag = firstValue(params.tag);

  const wall = listWall({ limit: 48, tag });
  const tags = listPublicTags();
  const collections = listPublishedCollections();
  const total = countPublicItems();
  // The public wall is identical for everyone; a signed-in admin only gets a marker.
  const session = await getSession();
  const activeTag = tag ? (tags.find((entry) => entry.slug === tag) ?? null) : null;

  return (
    <div className="min-h-dvh">
      <TopBar>
        <Link href="/" className="shrink-0 font-serif text-[13px] tracking-[0.18em] text-bone">
          波波陈列室
        </Link>
        <BarSep />
        <Link href="/upload" className="bar-cta" title="把你的图交上来，管理员审核后上墙">
          投稿
        </Link>
        <Link
          href="/admin"
          className={session ? "bar-admin-on" : "bar-quiet"}
          title={session ? `已登录：${session.username}，进入后台审核` : "管理员入口：审核、整理、删除"}
        >
          {session ? `管理 · ${session.username}` : "管理"}
        </Link>
        <BarSep />
        <span className="shrink-0 font-mono-label text-[10px] text-bone-dim">标本 {total} 件</span>

        {activeTag ? (
          <>
            <BarSep />
            <Link
              href="/"
              className="shrink-0 border-b border-bone-dim/40 pb-px font-serif text-[12px] text-bone"
              title="清除标签筛选"
            >
              #{activeTag.name} 全部
            </Link>
          </>
        ) : null}

        {collections.length > 0 ? (
          <>
            <BarSep />
            <span className="shrink-0 font-mono-label text-[10px] text-bone-dim">合集</span>
            {collections.map((collection) => (
              <Link
                key={collection.id}
                href={`/c/${collection.slug}`}
                className="shrink-0 font-serif text-[12px] text-bone-dim hover:text-bone"
              >
                {collection.title}
              </Link>
            ))}
          </>
        ) : null}

        {tags.length > 0 ? (
          <>
            <BarSep />
            <span className="shrink-0 font-mono-label text-[10px] text-bone-dim">标签</span>
            {tags.map((entry) => {
              const active = activeTag?.slug === entry.slug;
              return (
                <Link
                  key={entry.slug}
                  href={`/?tag=${encodeURIComponent(entry.slug)}`}
                  className={`shrink-0 font-serif text-[12px] hover:text-bone ${
                    active ? "border-b border-bone-dim/40 pb-px text-bone" : "text-bone-dim"
                  }`}
                >
                  #{entry.name}
                  <span className="ml-1 font-mono-label text-[9px] text-bone-dim/70">{entry.count}</span>
                </Link>
              );
            })}
          </>
        ) : null}
      </TopBar>

      <main className="mx-auto max-w-[1500px] px-3 pb-4 pt-3 sm:px-6 sm:pt-5">
        <Wall
          initial={wall}
          layout="issues"
          filter={{ tag }}
          empty={
            <EmptyState
              title={tag ? `没有「${activeTag?.name ?? tag}」这一格` : "陈列柜还空着"}
              note={
                tag
                  ? "这个标签下暂时没有已上架的标本，换个标签或回到整面墙看看。"
                  : "第一批标本正在校对与审核，通过之后会自己出现在这面墙上。"
              }
            />
          }
        />
      </main>

      <footer className="mx-auto flex max-w-[1500px] flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-hair px-3 py-6 font-mono-label text-[10px] text-bone-dim sm:px-6">
        <span>波波陈列室</span>
        <span aria-hidden>·</span>
        <span>{total} 件标本</span>
        <span aria-hidden>·</span>
        <span>全部内容均经人工审核</span>
      </footer>
    </div>
  );
}
