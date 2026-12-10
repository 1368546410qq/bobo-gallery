"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, type TouchEvent as ReactTouchEvent } from "react";
import type { WallItem } from "@/lib/query";
import { formatBytes, formatDims, formatDuration, kindChip, specimenNo } from "./format";

export type LightboxProps = {
  items: WallItem[];
  index: number;
  onClose: () => void;
  onIndexChange: (index: number) => void;
};

const SWIPE_CLOSE_PX = 90;
const SWIPE_STEP_PX = 60;

/** In-place viewer: nothing navigates, the plate you clicked stays where it was. */
export function Lightbox({ items, index, onClose, onIndexChange }: LightboxProps) {
  const item = items[index];
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const restoreRef = useRef<Element | null>(null);
  const dragRef = useRef<{ x: number; y: number } | null>(null);

  const step = useCallback(
    (delta: number) => {
      const next = index + delta;
      if (next >= 0 && next < items.length) onIndexChange(next);
    },
    [index, items.length, onIndexChange],
  );

  useEffect(() => {
    restoreRef.current = document.activeElement;
    closeRef.current?.focus();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        step(1);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        step(-1);
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      const restore = restoreRef.current;
      if (restore instanceof HTMLElement) restore.focus();
    };
  }, [onClose, step]);

  const onTouchStart = (event: ReactTouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    if (touch) dragRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const onTouchMove = (event: ReactTouchEvent<HTMLDivElement>) => {
    const start = dragRef.current;
    const panel = panelRef.current;
    const touch = event.touches[0];
    if (!start || !panel || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (dy > 0 && Math.abs(dy) > Math.abs(dx)) {
      panel.style.transform = `translateY(${dy}px)`;
      panel.style.opacity = String(Math.max(0.35, 1 - dy / 420));
    }
  };

  const onTouchEnd = (event: ReactTouchEvent<HTMLDivElement>) => {
    const start = dragRef.current;
    const panel = panelRef.current;
    dragRef.current = null;
    if (panel) {
      panel.style.transform = "";
      panel.style.opacity = "";
    }
    const touch = event.changedTouches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dy) > Math.abs(dx)) {
      if (dy > SWIPE_CLOSE_PX) onClose();
      return;
    }
    if (dx < -SWIPE_STEP_PX) step(1);
    else if (dx > SWIPE_STEP_PX) step(-1);
  };

  if (!item) return null;

  const label = `${specimenNo(index + 1)} · ${formatDims(item.width, item.height)} · ${formatBytes(item.bytes)}`;
  const duration = formatDuration(item.durationMs);
  const chip = kindChip(item.kind);
  const animated = (item.kind === "gif" || item.kind === "video") && item.loop !== null;
  const still = item.preview ?? item.thumb;

  return (
    <div
      className="lb-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="lb-panel"
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        <div className="lb-media">
          {animated && item.loop ? (
            <video
              key={item.id}
              src={item.loop}
              poster={still}
              width={item.width}
              height={item.height}
              autoPlay
              muted
              loop
              playsInline
              preload="auto"
            />
          ) : (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              key={item.id}
              src={still}
              alt={item.title ?? ""}
              width={item.width}
              height={item.height}
            />
          )}
        </div>

        <div className="lb-bar">
          <span>
            {label}
            {chip ? ` · ${chip}` : ""}
            {duration ? ` · ${duration}` : ""}
          </span>
          <span className="flex items-center gap-4">
            <Link href={`/item/${item.id}`} className="hover:text-bone">
              详情页
            </Link>
            <a href={`/download/${item.id}`} className="hover:text-bone">
              下载原件
            </a>
            <span className="text-bone-dim/60">
              {index + 1}/{items.length}
            </span>
          </span>
        </div>
      </div>

      {index > 0 ? (
        <button type="button" className="lb-step left-2" onClick={() => step(-1)} aria-label="上一件">
          ←
        </button>
      ) : null}
      {index < items.length - 1 ? (
        <button type="button" className="lb-step right-2" onClick={() => step(1)} aria-label="下一件">
          →
        </button>
      ) : null}
      <button ref={closeRef} type="button" className="lb-close" onClick={onClose} aria-label="关闭">
        关闭
      </button>
    </div>
  );
}
