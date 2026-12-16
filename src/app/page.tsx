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
import { HeaderPanel } from "@/components/site/HeaderPanel";
import "@/components/site/home-header.css";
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
import { getPublicGuide } from "@/lib/bobo-guide";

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
  const guide = getPublicGuide();
  const filtered = Boolean(q || tag || sort === "likes");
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
        <header className="home-header" id="home-header">
          <nav aria-label="陈列室">
            <Link href="/" className="home-brand">波波陈列室</Link>
            <HeaderPanel
              kind="browse"
              label="搜索馆藏、排序、标签和合集"
              trigger={<>
                <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
                  <circle cx="8.5" cy="8.5" r="6" /><path d="m13 13 5 5" />
                </svg>
                <span className="browse-label">{filtered ? "已筛选" : "馆藏"}</span>
                <span className="browse-caption">
                  {q || (tag ? `#${activeTag?.name ?? tag}` : sort === "likes" ? "最热" : `${total} 件`)}
                </span>
              </>}
            >
              <SearchField current={filters} />
              <div className="browse-row">
                <SortToggle current={filters} />
                {filtered && <WallFilterLink filters={{}}>重置全部</WallFilterLink>}
              </div>
              {tag && <WallFilterLink className="browse-active" filters={{ q, sort }} title="清除标签筛选">
                #{activeTag?.name ?? tag} ×
              </WallFilterLink>}
              {collections.length > 0 && <section>
                <h2>合集</h2>
                <div className="browse-links">
                  {collections.map((collection) => (
                    <Link key={collection.id} href={`/c/${collection.slug}`}>{collection.title}</Link>
                  ))}
                </div>
              </section>}
              {tags.length > 0 && <section>
                <h2>标签</h2>
                <div className="browse-links">
                  {tags.map((entry) => (
                    <WallFilterLink key={entry.slug} filters={{ q, tag: entry.slug, sort }}
                      aria-current={tag === entry.slug ? "true" : undefined}>
                      #{entry.name} <small>{entry.count}</small>
                    </WallFilterLink>
                  ))}
                </div>
              </section>}
            </HeaderPanel>
            <WallModeToggle />
            <div className="home-actions">
              {guide && <BoboGuide {...guide} />}
              <Link href="/play" prefetch={false}>游乐场</Link>
              <Link href="/upload" className="bar-cta" title="管理员审核后上墙">投稿</Link>
              <HeaderPanel kind="account" label="个人与管理" trigger={<>
                <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
                  <circle cx="10" cy="6" r="3.4" /><path d="M3 18v-1a7 5 0 0 1 14 0v1" />
                </svg>
                {visitor && <span className="account-name">{visitor.name}</span>}
              </>}>
                {visitor && <NameChip name={visitor.name} pendingName={visitor.pendingName} />}
                <Link href="/admin" className={session ? "bar-admin-on" : "bar-quiet"}>
                  {session ? `管理 · ${session.username}` : "管理员入口"}
                </Link>
              </HeaderPanel>
            </div>
          </nav>
        </header>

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
