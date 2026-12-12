"use client";

import Link from "next/link";
import { ViewTransition, useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";
import type { WallItem } from "@/lib/query";
import { formatBytes, formatDims, formatDuration, kindChip, specimenNo } from "./format";
import { useWall } from "./wall-context";
import { ArtworkImage } from "./ArtworkImage";

export type LightboxProps = {
  items: readonly WallItem[];
  index: number;
  onClose: () => void;
  onIndexChange: (index: number) => void;
  restoreFocus?: boolean;
};

/** In-place viewer: nothing navigates, the plate you clicked stays where it was. */
export function Lightbox({ items, index, onClose, onIndexChange, restoreFocus = true }: LightboxProps) {
  const { startScreening } = useWall();
  const item = items[index];
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const restoreRef = useRef<Element | null>(null);
  const mediaRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ x: number; y: number; time: number; baseX: number; baseY: number; distance: number; scale: number; moved: boolean } | null>(null);
  const zoom = useRef({ scale: 1, x: 0, y: 0 });
  const lastTap = useRef(0);
  const direction = useRef(0);
  const previousIndex = useRef(index);

  const step = useCallback(
    (delta: number) => {
      const next = index + delta;
      if (next >= 0 && next < items.length) {
        direction.current = delta;
        const media = mediaRef.current;
        if (media && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          const old = media.querySelector<HTMLElement>("[data-item-media]");
          if (old) {
            const copy = old.cloneNode(true) as HTMLElement;
            copy.removeAttribute("data-item-media");
            copy.classList.add("lb-slide-old");
            media.appendChild(copy);
            const animation = copy.animate([{ transform: "translateX(0)", opacity: 1 }, { transform: `translateX(${-delta * 18}%)`, opacity: 0 }], { duration: 300, easing: "ease-out" });
            void animation.finished.then(() => copy.remove(), () => copy.remove());
          }
        }
        onIndexChange(next);
      }
    },
    [index, items.length, onIndexChange],
  );

  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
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
  });

  useEffect(() => {
    restoreRef.current = document.activeElement;
    closeRef.current?.focus({ preventScroll: true });

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => handleKeyDown(event);
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      const restore = restoreRef.current;
      if (restoreFocus && restore instanceof HTMLElement) restore.focus({ preventScroll: true });
    };
  }, [restoreFocus]);

  const applyTransform = (x: number, y: number, scale: number, returning = false) => {
    const media = mediaRef.current;
    if (!media) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    media.style.transition = returning && !reduced ? "transform 200ms ease-out" : "none";
    media.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
  };

  useLayoutEffect(() => {
    zoom.current = { scale: 1, x: 0, y: 0 };
    applyTransform(0, 0, 1);
    if (previousIndex.current !== index && mediaRef.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const element = mediaRef.current.querySelector<HTMLElement>("[data-item-media]");
      element?.animate([{ transform: `translateX(${direction.current * 18}%)`, opacity: 0 }, { transform: "translateX(0)", opacity: 1 }], { duration: 300, easing: "ease-out" });
    }
    previousIndex.current = index;
  }, [index]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "touch") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...pointers.current.values()];
    const distance = points.length > 1 ? Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) : 0;
    gesture.current = { x: event.clientX, y: event.clientY, time: performance.now(), baseX: zoom.current.x, baseY: zoom.current.y, distance, scale: zoom.current.scale, moved: points.length > 1 };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = gesture.current;
    if (!start || !pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...pointers.current.values()];
    if (points.length > 1 && start.distance) {
      const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
      zoom.current.scale = Math.min(3, Math.max(1, start.scale * distance / start.distance));
      if (zoom.current.scale === 1) zoom.current.x = zoom.current.y = 0;
      applyTransform(zoom.current.x, zoom.current.y, zoom.current.scale);
      start.moved = true;
      return;
    }
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.hypot(dx, dy) > 6) start.moved = true;
    if (zoom.current.scale > 1) {
      zoom.current.x = start.baseX + dx;
      zoom.current.y = start.baseY + dy;
      applyTransform(zoom.current.x, zoom.current.y, zoom.current.scale);
    } else if (dy > 0 && dy > Math.abs(dx)) {
      applyTransform(0, dy, Math.max(.8, 1 - dy / 1400));
      if (overlayRef.current) overlayRef.current.style.backgroundColor = `rgb(13 12 10 / ${Math.max(.2, .95 - dy / 500)})`;
    } else {
      applyTransform(dx, 0, 1);
    }
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = gesture.current;
    if (!start || !pointers.current.has(event.pointerId)) return;
    pointers.current.delete(event.pointerId);
    if (pointers.current.size) {
      const point = [...pointers.current.values()][0];
      gesture.current = { x: point.x, y: point.y, time: performance.now(), baseX: zoom.current.x, baseY: zoom.current.y, distance: 0, scale: zoom.current.scale, moved: true };
      return;
    }
    gesture.current = null;
    if (overlayRef.current) overlayRef.current.style.backgroundColor = "";
    if (event.type === "pointercancel") { applyTransform(zoom.current.x, zoom.current.y, zoom.current.scale, true); return; }
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!start.moved) {
      const now = performance.now();
      if (now - lastTap.current < 320) {
        zoom.current = { scale: zoom.current.scale > 1 ? 1 : 2, x: 0, y: 0 };
        applyTransform(0, 0, zoom.current.scale, true);
        lastTap.current = 0;
      } else lastTap.current = now;
      return;
    }
    if (zoom.current.scale > 1) return;
    applyTransform(0, 0, 1, true);
    if (dy > Math.abs(dx) && dy > 90) { onClose(); return; }
    const elapsed = Math.max(1, performance.now() - start.time);
    if (Math.abs(dx) > Math.abs(dy) && (Math.abs(dx) > (mediaRef.current?.clientWidth ?? innerWidth) * .25 || (Math.abs(dx) > 35 && Math.abs(dx) / elapsed > .5))) step(dx < 0 ? 1 : -1);
  };

  if (!item) return null;

  const label = `${specimenNo(index + 1)} · ${formatDims(item.width, item.height)} · ${formatBytes(item.bytes)}`;
  const duration = formatDuration(item.durationMs);
  const chip = kindChip(item.kind);
  const animated = (item.kind === "gif" || item.kind === "video") && item.loop !== null;
  const still = item.preview ?? item.thumb;

  return (
    <div
      ref={overlayRef}
      className="lb-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="lb-panel"
      >
        <ViewTransition name={`artwork-${item.id}`} default="none" share="artwork-morph"><div ref={mediaRef} className="lb-media" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd}>
          {animated && item.loop ? (
            <video
              key={item.id}
              data-item-media={item.id}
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
            <ArtworkImage blurDataUrl={item.blurDataUrl}
              key={item.id}
              data-item-media={item.id}
              src={still}
              alt={item.title ?? ""}
              width={item.width}
              height={item.height}
            />
          )}
        </div></ViewTransition>

        <div className="lb-bar">
          <span>
            {label}
            {chip ? ` · ${chip}` : ""}
            {duration ? ` · ${duration}` : ""}
          </span>
          <span className="flex items-center gap-4">
            <button type="button" className="hover:text-bone" onClick={() => startScreening(item.id)}>从这里开始放映</button>
            <Link href={`/item/${item.id}`} className="hover:text-bone" onNavigate={() => {
              try { sessionStorage.setItem("bobo-detail-return", `${location.pathname}${location.search}#${encodeURIComponent(`plate-${item.id}`)}`); } catch { /* Session storage can be unavailable. */ }
            }}>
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
