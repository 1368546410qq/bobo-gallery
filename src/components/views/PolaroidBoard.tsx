"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { formatDate } from "@/components/wall/format";
import { usePrefersReducedMotion } from "@/lib/hooks/useReducedMotion";
import { type WallItem } from "@/lib/query";

export type PolaroidBoardProps = {
  items: WallItem[];
  onOpen: (index: number) => void;
};

/** Beijing is UTC+8 with no DST, so a fixed shift is exact and needs no locale data. */
const BEIJING_OFFSET_MS = 8 * 3600 * 1000;
/** A press that travels further than this is a drag and must never open the lightbox. */
const DRAG_THRESHOLD_PX = 4;
/** Desk jitter stays small so the cards keep a rhythm instead of drifting into clutter. */
const OFFSET_RANGE_PX = 10;
const ROTATION_RANGE_DEG = 2.6;
/** Must match the media query in BOARD_CSS: below this the desk becomes a tidy grid. */
const NARROW_QUERY = "(max-width: 767px)";

type PolaroidPose = { rotate: number; offsetX: number; offsetY: number };

type PolaroidEntry = { item: WallItem; index: number; pose: PolaroidPose };

type PolaroidGroup = { key: string; label: string; entries: PolaroidEntry[] };

type CardStyle = CSSProperties & {
  "--p-x": string;
  "--p-y": string;
  "--p-r": string;
};

type DragSession = {
  id: string;
  pointerId: number;
  startX: number;
  startY: number;
  baseX: number;
  baseY: number;
};

type DragOffset = { x: number; y: number };

/** FNV-1a over the item id: one photo always lands at the same angle, server or client. */
function seedFromId(id: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i += 1) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Three disjoint bit slices of one seed, so tilt and both offsets never move together. */
function poseFromId(id: string): PolaroidPose {
  const seed = seedFromId(id);
  const tilt = ((seed % 1000) / 999) * 2 - 1;
  const jitterX = (((seed >>> 10) % 1000) / 999) * 2 - 1;
  const jitterY = (((seed >>> 20) % 1000) / 999) * 2 - 1;
  return {
    rotate: Math.round(tilt * ROTATION_RANGE_DEG * 100) / 100,
    offsetX: Math.round(jitterX * OFFSET_RANGE_PX),
    offsetY: Math.round(jitterY * OFFSET_RANGE_PX),
  };
}

/** Group key is YYYY-MM of the Beijing wall clock, never a locale-formatted string. */
function monthBucket(createdAt: number): { key: string; label: string } {
  const iso = new Date(createdAt + BEIJING_OFFSET_MS).toISOString();
  return { key: iso.slice(0, 7), label: `${iso.slice(0, 4)} 年 ${Number(iso.slice(5, 7))} 月` };
}

/** Groups keep arrival order, so a desk follows whatever sort the wall was handed. */
function buildBoard(items: WallItem[]): PolaroidGroup[] {
  const groups: PolaroidGroup[] = [];
  const byKey = new Map<string, PolaroidGroup>();
  items.forEach((item, index) => {
    const { key, label } = monthBucket(item.createdAt);
    let group = byKey.get(key);
    if (group === undefined) {
      group = { key, label, entries: [] };
      byKey.set(key, group);
      groups.push(group);
    }
    group.entries.push({ item, index, pose: poseFromId(item.id) });
  });
  return groups;
}

/** Drag is disabled on the narrow grid, where cards are laid out by the viewport, not by hand. */
function useNarrowViewport(): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const query = window.matchMedia(NARROW_QUERY);
    setNarrow(query.matches);
    const onChange = (event: MediaQueryListEvent) => setNarrow(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return narrow;
}

/**
 * Desk geometry lives in CSS because the narrow fallback has to be a media query:
 * measuring the viewport in JS would make the first paint depend on the client.
 */
const BOARD_CSS = `
.polaroid-card {
  transform: translate3d(var(--p-x, 0px), var(--p-y, 0px), 0) rotate(var(--p-r, 0deg));
  transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 220ms ease;
  will-change: transform;
  box-shadow: 0 12px 24px -16px rgba(6, 5, 4, 0.9), 0 2px 6px -4px rgba(6, 5, 4, 0.6);
}
.polaroid-card:hover {
  box-shadow: 0 20px 36px -18px rgba(6, 5, 4, 0.95), 0 3px 9px -4px rgba(6, 5, 4, 0.65);
}
.polaroid-card[data-dragging="true"] {
  transition: box-shadow 220ms ease;
  box-shadow: 0 28px 46px -18px rgba(0, 0, 0, 0.95);
  cursor: grabbing;
}
.polaroid-calm {
  transform: translate3d(var(--p-x, 0px), var(--p-y, 0px), 0);
  transition: none;
  will-change: auto;
}
.polaroid-calm[data-dragging="true"] {
  transition: none;
}
@media (min-width: 768px) {
  .polaroid-card {
    touch-action: none;
  }
}
@media (max-width: 767px) {
  .polaroid-card,
  .polaroid-calm {
    transform: none;
    transition: none;
    will-change: auto;
    touch-action: auto;
  }
}
`;

/**
 * Scatter-desk view: polaroid prints grouped by the month they were filed, tilted by a
 * deterministic per-id seed, draggable inside the session only (refresh resets the desk).
 */
export function PolaroidBoard({ items, onOpen }: PolaroidBoardProps) {
  const reduced = usePrefersReducedMotion();
  const narrow = useNarrowViewport();
  const groups = useMemo(() => buildBoard(items), [items]);
  const [offsets, setOffsets] = useState<Record<string, DragOffset>>({});
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [liftedId, setLiftedId] = useState<string | null>(null);
  const dragRef = useRef<DragSession | null>(null);
  const movedRef = useRef(false);

  const startDrag = (item: WallItem, event: ReactPointerEvent<HTMLButtonElement>) => {
    if (narrow || event.button !== 0) return;
    const offset = offsets[item.id];
    movedRef.current = false;
    dragRef.current = {
      id: item.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      baseX: offset?.x ?? 0,
      baseY: offset?.y ?? 0,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDraggingId(item.id);
  };

  const moveDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    if (!movedRef.current) {
      if (Math.hypot(deltaX, deltaY) < DRAG_THRESHOLD_PX) return;
      movedRef.current = true;
      setLiftedId(drag.id);
    }
    const x = drag.baseX + deltaX;
    const y = drag.baseY + deltaY;
    setOffsets((previous) => ({ ...previous, [drag.id]: { x, y } }));
  };

  const endDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDraggingId(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  if (items.length === 0) return null;

  return (
    <div className="relative">
      <style>{BOARD_CSS}</style>
      {groups.map((group) => (
        <section key={group.key} className="mb-14 last:mb-0">
          <h2 className="mb-7 flex items-center gap-3 font-mono-label text-[10px] font-normal tracking-[0.3em] text-bone-dim">
            <span>
              {group.label} · {group.entries.length} 件
            </span>
            <span aria-hidden className="h-px flex-1 bg-hair" />
          </h2>
          <div className="grid grid-cols-2 gap-x-3 gap-y-4 md:flex md:flex-wrap md:items-start md:justify-center md:gap-x-4 md:gap-y-9 md:px-1 md:py-2">
            {group.entries.map(({ item, index, pose }) => {
              const name = item.title ?? item.originalName;
              const offset = offsets[item.id];
              const dragging = draggingId === item.id;
              const cardStyle: CardStyle = {
                "--p-x": `${pose.offsetX + (offset?.x ?? 0)}px`,
                "--p-y": `${pose.offsetY + (offset?.y ?? 0)}px`,
                "--p-r": reduced ? "0deg" : `${pose.rotate}deg`,
                zIndex: dragging ? 30 : liftedId === item.id ? 20 : 1,
              };
              const moving = item.kind !== "image" && item.loop !== null;
              return (
                <div key={item.id} className="w-full shrink-0 md:w-[12.5rem]">
                  <button
                    type="button"
                    className={`polaroid-card${reduced ? " polaroid-calm" : ""} relative block w-full cursor-grab select-none border-0 bg-bone p-[9px] pb-0 text-left focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-vermilion`}
                    style={cardStyle}
                    data-dragging={dragging ? "true" : "false"}
                    onPointerDown={(event) => startDrag(item, event)}
                    onPointerMove={moveDrag}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                    onClick={() => {
                      if (movedRef.current) {
                        movedRef.current = false;
                        return;
                      }
                      onOpen(index);
                    }}
                    aria-label={`${name}，打开灯箱；按住可拖动`}
                  >
                    <span
                      className="relative block aspect-square w-full overflow-hidden bg-ink-2 bg-cover bg-center"
                      style={item.blurDataUrl ? { backgroundImage: `url("${item.blurDataUrl}")` } : undefined}
                    >
                      {moving ? (
                        <video
                          className="h-full w-full object-cover"
                          src={item.loop ?? undefined}
                          poster={item.thumb}
                          width={item.width}
                          height={item.height}
                          autoPlay
                          muted
                          loop
                          playsInline
                          preload="metadata"
                          draggable={false}
                          aria-hidden
                        />
                      ) : (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          className="h-full w-full object-cover"
                          src={item.thumb}
                          alt=""
                          width={item.width}
                          height={item.height}
                          loading="lazy"
                          decoding="async"
                          draggable={false}
                        />
                      )}
                    </span>
                    <span className="block px-1 pt-2 pb-2.5 text-center">
                      <span className="block truncate font-serif-cn text-[13px] leading-[1.35] text-ink">{name}</span>
                      <span className="mt-1 block font-mono-label text-[9px] tracking-[0.12em] text-ink/60">
                        {formatDate(item.createdAt)}
                      </span>
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
