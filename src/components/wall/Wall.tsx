"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { toggleLikeAction } from "@/lib/social-actions";
import type { WallItem, WallPage, WallSort } from "@/lib/query";
import { Coverflow } from "@/components/views/Coverflow";
import { PolaroidBoard } from "@/components/views/PolaroidBoard";
import { Stage } from "@/components/stage/Stage";
import { Issue } from "./Issue";
import { Lightbox } from "./Lightbox";
import { Plate } from "./Plate";

export type WallFilter = {
  tag?: string | null;
  q?: string | null;
  sort?: WallSort;
  collectionSlug?: string | null;
};

export type WallProps = {
  initial: WallPage;
  filter?: WallFilter;
  empty: ReactNode;
  /**
   * "issues" turns the wall into an editorial sequence: one cover work, then dated
   * 期展 sections on a repeating large/medium/small rhythm. "grid" is the flat
   * justified wall used where chronological grouping would be noise (collections).
   */
  layout?: "grid" | "issues";
  /** Admin-chosen cover; ignored when it is not inside the current filter. */
  coverId?: string | null;
  /** Which exhibit surface leads the page. */
  view?: "focus" | "coverflow" | "polaroid";
};

const PAGE_SIZE = 24;
const EAGER_PLATES = 8;
const NOTICE_MS = 4000;

type IssueGroup = { key: string; title: string; entries: { item: WallItem; index: number }[] };

const issueId = (key: string): string => `issue-${key}`;

/** Archive dates are Beijing time, matching formatDate, so grouping never shifts by host TZ. */
function groupByMonth(items: WallItem[], offset: number): IssueGroup[] {
  const groups: IssueGroup[] = [];
  for (let position = 0; position < items.length; position += 1) {
    const item = items[position]!;
    const date = new Date(item.createdAt + 8 * 3600 * 1000);
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    const key = `${year}-${String(month).padStart(2, "0")}`;
    const title = `${year} 年 ${month} 月`;
    const index = offset + position + 1;
    const last = groups.at(-1);
    if (last && last.key === key) last.entries.push({ item, index });
    else groups.push({ key, title, entries: [{ item, index }] });
  }
  return groups;
}

export function Wall({ initial, filter, empty, layout = "grid", coverId = null, view = "focus" }: WallProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [items, setItems] = useState<WallItem[]>(initial.items);
  const [exhausted, setExhausted] = useState<boolean>(initial.nextCursor === null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const cursorRef = useRef<string | null>(initial.nextCursor);
  const inFlightRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const loadMore = useCallback(async () => {
    const cursor = cursorRef.current;
    if (!cursor || inFlightRef.current) return;
    inFlightRef.current = true;
    setLoading(true);
    setFailed(false);
    try {
      const query = new URLSearchParams({ cursor, limit: String(PAGE_SIZE) });
      if (filter?.tag) query.set("tag", filter.tag);
      if (filter?.q) query.set("q", filter.q);
      if (filter?.sort) query.set("sort", filter.sort);
      if (filter?.collectionSlug) query.set("collection", filter.collectionSlug);
      const response = await fetch(`/api/items?${query.toString()}`);
      if (!response.ok) throw new Error(`wall request failed: ${response.status}`);
      const page = (await response.json()) as WallPage;
      setItems((previous) => [...previous, ...page.items]);
      cursorRef.current = page.nextCursor;
      setExhausted(page.nextCursor === null);
    } catch {
      setFailed(true);
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, [filter?.tag, filter?.q, filter?.sort, filter?.collectionSlug]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || exhausted || failed) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadMore();
      },
      { rootMargin: "900px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loadMore, exhausted, failed]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const closeViewer = useCallback(() => setOpenIndex(null), []);

  /** One flip, used before and after the round trip: the count answers the click at once. */
  const flipLike = useCallback((itemId: string) => {
    setItems((previous) =>
      previous.map((entry) =>
        entry.id === itemId
          ? {
              ...entry,
              likedByMe: !entry.likedByMe,
              likeCount: Math.max(entry.likeCount + (entry.likedByMe ? -1 : 1), 0),
            }
          : entry,
      ),
    );
  }, []);

  const toggleLike = useCallback(
    (itemId: string) => {
      flipLike(itemId);
      void toggleLikeAction(itemId)
        .then((result) => {
          if (result.ok) return;
          flipLike(itemId);
          setNotice(result.message);
        })
        .catch(() => {
          flipLike(itemId);
          setNotice("点赞没能送出，再试一次");
        });
    },
    [flipLike],
  );

  if (items.length === 0) {
    return <>{empty}</>;
  }

  const editorial = layout === "issues";
  // A hand-picked cover leads the wall; everything else keeps its chronological order.
  const ordered =
    editorial && coverId
      ? (() => {
          const chosen = items.find((item) => item.id === coverId);
          return chosen ? [chosen, ...items.filter((item) => item.id !== coverId)] : items;
        })()
      : items;
  const cover = editorial ? (ordered[0] ?? null) : null;
  const rest = cover ? ordered.slice(1) : ordered;
  const groups = editorial ? groupByMonth(rest, cover ? 1 : 0) : [];

  return (
    <>
      {view === "focus" ? (
        <Stage
          items={ordered}
          activeIndex={activeIndex}
          onSelect={setActiveIndex}
          onOpen={setOpenIndex}
        />
      ) : view === "coverflow" ? (
        <Coverflow
          items={ordered}
          activeIndex={activeIndex}
          onSelect={setActiveIndex}
          onOpen={setOpenIndex}
        />
      ) : (
        <PolaroidBoard items={ordered} onOpen={setOpenIndex} />
      )}

      {editorial && view === "focus" ? (
        groups.map((group) => (
          <Issue
            key={group.key}
            id={issueId(group.key)}
            title={group.title}
            note={`${group.entries.length} 件`}
            entries={group.entries}
            eagerUntil={EAGER_PLATES}
            onOpen={setOpenIndex}
            onLike={toggleLike}
          />
        ))
      ) : null}

      {!editorial && view === "focus" ? (
        <div className="wall-frame">
          <div className="wall-grid">
            {ordered.map((item, position) => (
              <Plate
                key={item.id}
                item={item}
                index={position + 1}
                eager={position < EAGER_PLATES}
                onOpen={() => setOpenIndex(position)}
                onLike={toggleLike}
              />
            ))}
          </div>
        </div>
      ) : null}

      <div ref={sentinelRef} aria-hidden className="h-px w-full" />

      <div className="flex items-center justify-center gap-4 py-10 font-mono-label text-[10px] text-bone-dim">
        {failed ? (
          <>
            <span>取件失败</span>
            <button type="button" className="border border-hair px-2 py-1 hover:text-bone" onClick={() => void loadMore()}>
              重试
            </button>
          </>
        ) : loading ? (
          <span>正在取件…</span>
        ) : exhausted ? (
          <span>已到柜底 · 共 {items.length} 件</span>
        ) : (
          <span />
        )}
      </div>

      {notice ? (
        <div
          role="status"
          className="fixed left-1/2 top-12 z-[70] -translate-x-1/2 border border-hair bg-ink-2 px-3 py-1.5 font-mono-label text-[10px] text-bone-dim shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
        >
          {notice}
        </div>
      ) : null}

      {openIndex !== null ? (
        <Lightbox items={ordered} index={openIndex} onClose={closeViewer} onIndexChange={setOpenIndex} />
      ) : null}
    </>
  );
}
