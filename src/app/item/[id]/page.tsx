import type { Metadata } from "next";
import { ViewTransition } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getItemDetail, listComments, listOwnedCollections, mediaUrl } from "@/lib/query";
import { getVisitor } from "@/lib/visitor";
import { BarSep, TopBar } from "@/components/site/TopBar";
import { AddToCollection } from "@/components/collection/AddToCollection";
import { CommentThread } from "@/components/item/CommentThread";
import { LikeButton } from "@/components/item/LikeButton";
import { NameHint } from "@/components/item/NameHint";
import { TagEditor } from "@/components/item/TagEditor";
import { WallReturnLink } from "@/components/item/WallReturnLink";
import { ArtworkImage } from "@/components/wall/ArtworkImage";
import { relativeTime, type CommentView } from "@/components/item/shared";
import {
  formatBytes,
  formatDate,
  formatDims,
  formatDuration,
  kindName,
} from "@/components/wall/format";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const item = getItemDetail(id, null);
  if (!item) return { title: "标本未找到" };

  const title = item.title ?? `${kindName(item.kind)} ${formatDims(item.width, item.height)}`;
  const image = item.preview ?? item.thumb;
  const description = `${formatDims(item.width, item.height)} · ${formatBytes(item.bytes)}，收录于波波陈列室。`;

  return {
    title,
    description,
    openGraph: {
      type: "article",
      title,
      description,
      images: [{ url: image, width: item.width, height: item.height, alt: title }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default async function ItemPage({ params }: PageProps) {
  const { id } = await params;
  const visitor = await getVisitor();
  const item = getItemDetail(id, visitor?.id ?? null);
  if (!item) notFound();

  const session = await getSession();
  const visitorName = visitor?.name ?? null;
  // Only the visitor's own collections are ever offered here.
  const ownCollections = visitor
    ? listOwnedCollections(visitor.id).map((row) => ({ id: row.id, title: row.title, itemCount: row.itemCount }))
    : [];
  const isAdmin = session !== null;

  // Times are rendered here, once, so server HTML and hydration cannot disagree.
  const now = Date.now();
  const comments: CommentView[] = listComments(id).map((comment) => ({
    id: comment.id,
    authorName: comment.authorName,
    body: comment.body,
    timeLabel: relativeTime(comment.createdAt, now),
  }));

  const still = item.preview ?? item.thumb;
  const animated = (item.kind === "gif" || item.kind === "video") && item.loop !== null;
  const duration = formatDuration(item.durationMs);

  const rows: [string, string][] = [
    ["类型", kindName(item.kind)],
    ["尺寸", formatDims(item.width, item.height)],
    ["体积", formatBytes(item.bytes)],
  ];
  if (duration) rows.push(["时长", duration]);
  rows.push(["收录", formatDate(item.createdAt)]);
  if (item.uploaderName) rows.push(["提供者", item.uploaderName]);
  rows.push(["文件", item.originalName]);
  rows.push(["藏品号", item.id]);

  return (
    <div className="min-h-dvh">
      <TopBar>
        <WallReturnLink className="shrink-0 font-mono-label text-[10px] text-bone-dim hover:text-bone">
          ← 墙面
        </WallReturnLink>
        <BarSep />
        <span className="shrink-0 font-serif text-[13px] tracking-[0.14em] text-bone">波波陈列室</span>
        <BarSep />
        <span className="shrink-0 font-mono-label text-[10px] text-bone-dim">
          {formatDims(item.width, item.height)} · {formatBytes(item.bytes)}
        </span>
      </TopBar>

      <main className="mx-auto max-w-[1500px] px-3 py-5 sm:px-6 lg:py-8">
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-14">
          <figure className="min-w-0">
            {/* The plate frame hugs the specimen, and the caption rides with it:
                a full-width frame reads as an empty box. */}
            <div className="mx-auto w-fit max-w-full">
              <ViewTransition name={`artwork-${item.id}`} default="none" share="artwork-morph"><div className="bg-ink-2 shadow-[inset_0_0_0_1px_var(--color-hair)]">
                {animated && item.loop ? (
                  <video
                    data-item-media={item.id}
                    src={item.loop}
                    poster={still}
                    width={item.width}
                    height={item.height}
                    autoPlay
                    muted
                    loop
                    playsInline
                    className="block h-auto max-h-[78dvh] w-auto max-w-full"
                  />
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <ArtworkImage blurDataUrl={item.blurDataUrl} data-item-media={item.id}
                    src={still}
                    alt={item.title ?? "标本"}
                    width={item.width}
                    height={item.height}
                    className="block h-auto max-h-[78dvh] w-auto max-w-full"
                  />
                )}
              </div></ViewTransition>
              <figcaption className="mt-2 flex flex-wrap items-baseline gap-x-3 font-mono-label text-[10px] text-bone-dim">
                <span>{formatDims(item.width, item.height)}</span>
                <span aria-hidden>·</span>
                <span>{formatBytes(item.bytes)}</span>
                <span aria-hidden>·</span>
                <a href={mediaUrl(item.storageKey, "orig")} target="_blank" rel="noreferrer" className="hover:text-bone">
                  查看原图
                </a>
              </figcaption>
            </div>
          </figure>

          <aside className="min-w-0">
            <h1 className="font-serif text-[18px] leading-snug tracking-[0.02em] text-bone">
              {item.title ?? "无题"}
            </h1>

            <dl className="mt-5 border-y border-hair font-mono-label text-[10px]">
              {rows.map(([label, value], position) => (
                <div
                  key={label}
                  className={`grid grid-cols-[4rem_1fr] gap-3 py-2 ${position > 0 ? "border-t border-hair" : ""}`}
                >
                  <dt className="text-bone-dim/70">{label}</dt>
                  <dd className="break-all text-bone-dim">{value}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <LikeButton
                itemId={item.id}
                likeCount={item.likeCount}
                likedByMe={item.likedByMe}
                visitorName={visitorName}
              />
              <Link
                href="#comments"
                className="border border-hair px-3 py-1.5 font-mono-label text-[10px] text-bone-dim hover:border-bone-dim hover:text-bone"
              >
                评论 {item.commentCount}
              </Link>
            </div>
            {visitorName === null ? (
              <div className="mt-2">
                <NameHint />
              </div>
            ) : null}

            <TagEditor itemId={item.id} tags={item.tagList} visitorName={visitorName} isAdmin={isAdmin} />

            <AddToCollection itemId={item.id} collections={ownCollections} visitorName={visitorName} />

            <div className="mt-6 flex flex-wrap items-center gap-2 font-mono-label text-[10px]">
              <a href={`/download/${item.id}`} className="border border-hair px-3 py-1.5 text-bone hover:border-bone-dim">
                下载原件
              </a>
              <WallReturnLink className="border border-hair px-3 py-1.5 text-bone-dim hover:border-bone-dim hover:text-bone">
                回到墙面
              </WallReturnLink>
            </div>
          </aside>
        </div>

        <div className="mt-10 border-t border-hair pt-6 sm:mt-12">
          <CommentThread
            itemId={item.id}
            comments={comments}
            visitorName={visitorName}
            isAdmin={isAdmin}
          />
        </div>
      </main>
    </div>
  );
}
