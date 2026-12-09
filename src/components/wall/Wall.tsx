"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { WallItem, WallPage } from "@/lib/query";
import { Featured } from "./Featured";
import { Issue } from "./Issue";
import { Lightbox } from "./Lightbox";
import { Plate } from "./Plate";

export type WallFilter = {
  tag?: string | null;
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
};

const PAGE_SIZE = 24;
const EAGER_PLATES = 8;

type IssueGroup = { key: string; title: string; entries: { item: WallItem; index: number }[] };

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

export function Wall({ initial, filter, empty, layout = "grid" }: WallProps) {
  const [items, setItems] = useState<WallItem[]>(initial.items);
  const [exhausted, setExhausted] = useState<boolean>(initial.nextCursor === null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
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
  }, [filter?.tag, filter?.collectionSlug]);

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

  const closeViewer = useCallback(() => setOpenIndex(null), []);

  if (items.length === 0) {
    return <>{empty}</>;
  }

  const editorial = layout === "issues";
  const cover = editorial ? (items[0] ?? null) : null;
  const rest = cover ? items.slice(1) : items;
  const groups = editorial ? groupByMonth(rest, cover ? 1 : 0) : [];

  return (
    <>
      {cover ? <Featured item={cover} onOpen={() => setOpenIndex(0)} /> : null}

      {editorial ? (
        groups.map((group) => (
          <Issue
            key={group.key}
            title={group.title}
            note={`${group.entries.length} 件`}
            entries={group.entries}
            eagerUntil={EAGER_PLATES}
            onOpen={setOpenIndex}
          />
        ))
      ) : (
        <div className="wall-frame">
          <div className="wall-grid">
            {items.map((item, position) => (
              <Plate
                key={item.id}
                item={item}
                index={position + 1}
                eager={position < EAGER_PLATES}
                onOpen={() => setOpenIndex(position)}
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
        ) : loading ? (
          <span>正在取件…</span>
        ) : exhausted ? (
          <span>已到柜底 · 共 {items.length} 件</span>
        ) : (
          <span />
        )}
      </div>

      {openIndex !== null ? (
        <Lightbox items={items} index={openIndex} onClose={closeViewer} onIndexChange={setOpenIndex} />
      ) : null}
    </>
  );
}
