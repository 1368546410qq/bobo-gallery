"use client";

import { createContext, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toggleLikeAction } from "@/lib/social-actions";
import type { WallItem, WallPage, WallSort } from "@/lib/query";
import { pinWallCover, WALL_PAGE_SIZE } from "@/lib/wall-order";
import { plateId, revealPlate } from "./plate-anchor";
import { Featured } from "./Featured";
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
  children?: ReactNode;
};

type JumpOptions = { issueId?: string; onArrive?: () => void };
type Destination = JumpOptions & { itemId: string };

export const WallContext = createContext<{
  jumpTo: (itemId: string, options?: JumpOptions) => Promise<boolean>;
  loadedItems: readonly WallItem[];
  featuredId: string | null;
} | null>(null);

const EAGER_PLATES = 8;
const NOTICE_MS = 4000;

type IssueGroup = { key: string; title: string; entries: { item: WallItem; index: number }[] };

const issueId = (key: string): string => `issue-${key}`;

/** Archive dates are Beijing time, matching formatDate, so grouping never shifts by host TZ. */
function groupByMonth(items: WallItem[], offset: number): IssueGroup[] {
  const groups: IssueGroup[] = [];
  const seenMonths = new Set<string>();
  for (let position = 0; position < items.length; position += 1) {
    const item = items[position]!;
    const date = new Date(item.createdAt + 8 * 3600 * 1000);
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    const key = `${year}-${String(month).padStart(2, "0")}`;
    const title = `${year} 年 ${month} 月`;
    const index = offset + position + 1;
    const last = groups.at(-1);
    if (last?.title === title) {
      last.entries.push({ item, index });
    } else {
      // Ranked walls can return to a month after a different one.
      groups.push({ key: seenMonths.has(key) ? `${key}-${index}` : key, title, entries: [{ item, index }] });
      seenMonths.add(key);
    }
  }
  return groups;
}

export function Wall({ initial, filter, empty, layout = "grid", coverId = null, children }: WallProps) {
  const [items, setItems] = useState<WallItem[]>(initial.items);
  const [exhausted, setExhausted] = useState<boolean>(initial.nextCursor === null);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [destination, setDestination] = useState<Destination | null>(null);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const cursorRef = useRef<string | null>(initial.nextCursor);
  const inFlightRef = useRef<Promise<boolean> | null>(null);
  const loadedIdsRef = useRef(new Set(initial.items.map(({ id }) => id)));
  const seenCursorsRef = useRef(new Set(initial.nextCursor ? [initial.nextCursor] : []));
  const jumpRef = useRef<Destination | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const loadMore = useCallback((): Promise<boolean> => {
    if (inFlightRef.current) return inFlightRef.current;
    const cursor = cursorRef.current;
    if (!cursor) return Promise.resolve(false);

    setLoading(true);
    setFailed(false);
    const request = (async () => {
      try {
        const query = new URLSearchParams({ cursor, limit: String(WALL_PAGE_SIZE) });
        if (filter?.tag) query.set("tag", filter.tag);
        if (filter?.q) query.set("q", filter.q);
        if (filter?.sort) query.set("sort", filter.sort);
        if (filter?.collectionSlug) query.set("collection", filter.collectionSlug);
        const response = await fetch(`/api/items?${query.toString()}`);
        if (!response.ok) throw new Error(`wall request failed: ${response.status}`);
        const page = (await response.json()) as WallPage;
        const additions = page.items.filter(({ id }) => {
          if (loadedIdsRef.current.has(id)) return false;
          loadedIdsRef.current.add(id);
          return true;
        });
        if (additions.length) setItems((previous) => [...previous, ...additions]);
        // A repeated cursor cannot make further progress even if the server says it can.
        const next = page.nextCursor;
        cursorRef.current = next && !seenCursorsRef.current.has(next) ? next : null;
        if (cursorRef.current) seenCursorsRef.current.add(cursorRef.current);
        setExhausted(cursorRef.current === null);
        return true;
      } catch {
        setFailed(true);
        return false;
      } finally {
        inFlightRef.current = null;
        setLoading(false);
      }
    })();
    inFlightRef.current = request;
    return request;
  }, [filter?.tag, filter?.q, filter?.sort, filter?.collectionSlug]);

  const jumpTo = useCallback(async (itemId: string, options?: JumpOptions) => {
    if (!itemId) return false;
    if (jumpRef.current?.itemId === itemId && jumpRef.current.issueId === options?.issueId) {
      if (options?.onArrive) jumpRef.current.onArrive = options.onArrive;
      return true;
    }
    const request = { itemId, ...options };
    jumpRef.current = request;
    setDestination(null);
    setLocating(!loadedIdsRef.current.has(itemId));
    try {
      while (jumpRef.current === request && !loadedIdsRef.current.has(itemId) && cursorRef.current) {
        if (!(await loadMore())) break;
      }
      if (jumpRef.current !== request || !loadedIdsRef.current.has(itemId)) return false;
      setDestination(request);
      return true;
    } finally {
      if (jumpRef.current === request) {
        jumpRef.current = null;
        setLocating(false);
      }
    }
  }, [loadMore]);
  const editorial = layout === "issues";
  // A hand-picked cover leads the wall; the remaining entries retain query order.
  const ordered = useMemo(() => editorial ? pinWallCover(items, coverId) : items, [editorial, items, coverId]);
  const cover = editorial ? (ordered[0] ?? null) : null;
  const featuredId = cover?.id ?? null;
  const context = useMemo(() => ({ jumpTo, loadedItems: ordered, featuredId }), [jumpTo, ordered, featuredId]);

  useEffect(() => {
    const jumpFromHash = () => {
      let anchor: string;
      try {
        anchor = decodeURIComponent(window.location.hash.slice(1));
      } catch {
        return;
      }
      if (anchor.startsWith("plate-")) void jumpTo(anchor.slice("plate-".length));
    };
    jumpFromHash();
    window.addEventListener("hashchange", jumpFromHash);
    return () => {
      jumpRef.current = null;
      window.removeEventListener("hashchange", jumpFromHash);
    };
  }, [jumpTo]);

  useEffect(() => {
    if (!destination) return;
    const anchor = destination.issueId ?? plateId(destination.itemId);
    const element = document.getElementById(anchor);
    if (!element) return;
    const hash = `#${encodeURIComponent(anchor)}`;
    if (window.location.hash !== hash) window.history.replaceState(null, "", hash);
    return revealPlate(element, destination.onArrive, Boolean(destination.issueId));
  }, [destination]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || exhausted || failed) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!jumpRef.current && entries.some((entry) => entry.isIntersecting)) void loadMore();
      },
      { rootMargin: "900px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loadMore, exhausted, failed, locating]);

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
    return <WallContext.Provider value={context}>{children}{empty}</WallContext.Provider>;
  }

  const rest = cover ? ordered.slice(1) : ordered;
  const groups = editorial ? groupByMonth(rest, cover ? 1 : 0) : [];

  return (
    <WallContext.Provider value={context}>
      {children}
      {cover ? <Featured item={cover} onOpen={() => setOpenIndex(0)} /> : null}

      {editorial ? (
        groups.map((group, issueIndex) => (
          <Issue
            key={group.key}
            id={issueId(group.key)}
            issueIndex={issueIndex}
            title={group.title}
            note={`${group.entries.length} 件`}
            entries={group.entries}
            eagerUntil={EAGER_PLATES}
            onOpen={setOpenIndex}
            onLike={toggleLike}
          />
        ))
      ) : (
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
      )}

      <div ref={sentinelRef} aria-hidden className="h-px w-full" />

      <div className="flex items-center justify-center gap-4 py-10 font-mono-label text-[10px] text-bone-dim">
        {failed ? (
          <>
            <span>取件失败</span>
            <button type="button" className="border border-hair px-2 py-1 hover:text-bone" onClick={() => void loadMore()}>
              重试
            </button>
          </>
        ) : loading || locating ? (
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
    </WallContext.Provider>
  );
}
