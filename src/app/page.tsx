import Link from "next/link";
import { getSession } from "@/lib/auth";
import {
  countPublicItems,
  listHomeCovers,
  listPublicTags,
  listPublishedCollections,
  listWall,
  type WallSort,
} from "@/lib/query";
import { getVisitor } from "@/lib/visitor";
import { pinWallCovers, WALL_PAGE_SIZE } from "@/lib/wall-order";
import { BarSep, TopBar } from "@/components/site/TopBar";
import { EmptyState } from "@/components/site/EmptyState";
import { NameChip } from "@/components/site/NameChip";
import { SearchField } from "@/components/site/SearchField";
import { SortToggle } from "@/components/site/SortToggle";
import { NameGate } from "@/components/social/NameGate";
import { HomeWall } from "@/components/wall/Wall";
import { WallProvider } from "@/components/wall/WallProvider";
import { WallFilterLink, WallModeToggle } from "@/components/wall/WallControls";
import { wallHref } from "@/components/wall/format";
import BoboGuide from "@/components/site/BoboGuide";
import { getGuideConfig } from "@/lib/bobo-guide";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{
  tag?: string | string[] | undefined;
  q?: string | string[] | undefined;
  sort?: string | string[] | undefined;
  view?: string | string[] | undefined;
}>;

function firstValue(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value && value.length > 0 ? value : null;
}

export default async function HomePage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const tag = firstValue(params.tag);
  const parsedQ = firstValue(params.q)?.trim() ?? "";
  const q = parsedQ.length > 0 ? parsedQ : null;
  const sort: WallSort = firstValue(params.sort) === "likes" ? "likes" : "new";

  const session = await getSession();
  // The viewer's own id is what turns a like count into "you liked this".
  const visitor = await getVisitor();
  const viewerId = visitor?.id ?? null;
  const filters = { tag, q, sort };
  const page = listWall({ limit: WALL_PAGE_SIZE, ...filters, viewerId });
  const covers = listHomeCovers(filters, viewerId);
  const coverIds = covers.map(({ id }) => id);
  const wall = { ...page, items: pinWallCovers([...covers, ...page.items], coverIds) };
  const tags = listPublicTags();
  const collections = listPublishedCollections();
  const total = countPublicItems();
  const activeTag = tag ? (tags.find((entry) => entry.slug === tag) ?? null) : null;

  const emptyTitle = q
    ? `没有「${q}」这一格`
    : tag
      ? `没有「${activeTag?.name ?? tag}」这一格`
      : "陈列柜还空着";
  const emptyNote = q
    ? "搜索只认标签、上传者和文件名。换个词，或者回到整面墙看看。"
    : tag
      ? "这个标签下暂时没有已上架的标本，换个标签或回到整面墙看看。"
      : "第一批标本正在校对与审核，通过之后会自己出现在这面墙上。";

  return (
    <div className="home-gallery min-h-dvh">
      <WallProvider
        key={`${wallHref(filters)}:${coverIds.join(",")}`}
        initial={wall}
        layout="issues"
        coverIds={coverIds}
        filter={filters}
        requestedView={Array.isArray(params.view) ? params.view[0] : params.view}
      >
        <TopBar>
          <Link href="/" className="shrink-0 font-serif text-[13px] tracking-[0.18em] text-bone">
            波波陈列室
          </Link>
          <BarSep />
          <Link href="/upload" className="bar-cta" title="把你的图交上来，管理员审核后上墙">
            投稿
          </Link>
          <Link href="/play" prefetch={false} className="bar-quiet">游乐场</Link>
          <Link
            href="/admin"
            className={session ? "bar-admin-on" : "bar-quiet"}
            title={session ? `已登录：${session.username}，进入后台审核` : "管理员入口：审核、整理、删除"}
          >
            {session ? `管理 · ${session.username}` : "管理"}
          </Link>
          {visitor ? <NameChip name={visitor.name} pendingName={visitor.pendingName} /> : null}
          <BarSep />
          <SearchField current={filters} />
          <SortToggle current={filters} />
          <WallModeToggle />
          <BoboGuide configured={Boolean(getGuideConfig().sealedKey)} />
          <BarSep />
          <span className="shrink-0 font-mono-label text-[10px] text-bone-dim">标本 {total} 件</span>

          {q ? (
            <>
              <BarSep />
              <span className="shrink-0 max-w-[18ch] truncate border-b border-bone-dim/40 pb-px font-serif text-[12px] text-bone" title="正在按这个词筛选">
                「{q}」
              </span>
              <WallFilterLink
                filters={{ tag, sort }}
                className="shrink-0 font-mono-label text-[10px] text-bone-dim hover:text-bone"
                title="清除搜索"
              >
                清除
              </WallFilterLink>
            </>
          ) : null}

          {activeTag ? (
            <>
              <BarSep />
              <WallFilterLink
                filters={{ q, sort }}
                className="shrink-0 border-b border-bone-dim/40 pb-px font-serif text-[12px] text-bone"
                title="清除标签筛选"
              >
                #{activeTag.name} 全部
              </WallFilterLink>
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
                  <WallFilterLink
                    key={entry.slug}
                    filters={{ q, tag: entry.slug, sort }}
                    className={`shrink-0 font-serif text-[12px] hover:text-bone ${
                      active ? "border-b border-bone-dim/40 pb-px text-bone" : "text-bone-dim"
                    }`}
                  >
                    #{entry.name}
                    <span className="ml-1 font-mono-label text-[9px] text-bone-dim/70">{entry.count}</span>
                  </WallFilterLink>
                );
              })}
            </>
          ) : null}
        </TopBar>

        <HomeWall empty={<EmptyState title={emptyTitle} note={emptyNote} />} />
      </WallProvider>

      {visitor ? null : <NameGate />}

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
