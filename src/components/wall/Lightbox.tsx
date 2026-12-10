"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type TouchEvent as ReactTouchEvent,
} from "react";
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

const WALL_STORAGE_KEY = "bobo-lb-wall";

/** Loupe: a 180px circle sampling the still at 2.2x through background-size/position. */
const LENS_SIZE_PX = 180;
const LENS_ZOOM = 2.2;
const FINE_POINTER_QUERY = "(hover: hover) and (pointer: fine)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

type WallId = "dark" | "bone" | "walnut";

/* Three wall finishes. Each one re-declares the ink/bone tokens *inside the
   overlay subtree only*: the .lb-* rules in globals.css and every Tailwind
   utility below read those variables, so the whole room (overlay wash, media
   frame, bar text, step buttons) flips with the wall and light walls get dark
   ink on light bone without a second palette. */
const WALLS: Record<WallId, { label: string; vars: CSSProperties; veil: string }> = {
  dark: {
    label: "暗房",
    vars: {},
    veil: "none",
  },
  bone: {
    label: "米白",
    vars: {
      "--color-ink": "#efe9df",
      "--color-ink-2": "#e3dbcd",
      "--color-bone": "#14120f",
      "--color-bone-dim": "#6b6459",
      "--color-hair": "#cfc5b4",
      "--color-vermilion": "#a83a25",
    } as CSSProperties,
    veil: "radial-gradient(130% 100% at 50% 0%, rgba(255, 255, 255, 0.55), rgba(255, 255, 255, 0) 62%)",
  },
  walnut: {
    label: "胡桃木",
    vars: {
      "--color-ink": "#2a1c13",
      "--color-ink-2": "#33241a",
      "--color-bone": "#f2ede4",
      "--color-bone-dim": "#c3ab92",
      "--color-hair": "#4a3728",
      "--color-vermilion": "#d9613f",
    } as CSSProperties,
    veil: "radial-gradient(130% 100% at 50% 0%, rgba(255, 226, 196, 0.09), rgba(0, 0, 0, 0) 60%)",
  },
};

const WALL_ORDER: WallId[] = ["dark", "bone", "walnut"];

function isWallId(value: string | null): value is WallId {
  return value === "dark" || value === "bone" || value === "walnut";
}

function cssUrl(url: string): string {
  return `url("${url.replace(/"/g, "%22")}")`;
}

/** In-place viewer: nothing navigates, the plate you clicked stays where it was. */
export function Lightbox({ items, index, onClose, onIndexChange }: LightboxProps) {
  const item = items[index];
  const panelRef = useRef<HTMLDivElement | null>(null);
  const mediaRef = useRef<HTMLDivElement | null>(null);
  const lensRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const restoreRef = useRef<Element | null>(null);
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const [wall, setWall] = useState<WallId>("dark");
  const [lensEnabled, setLensEnabled] = useState(false);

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

  /* The wall is read after mount (never during render) so server markup and the
     first client paint agree; a throwing storage API just keeps 暗房. */
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(WALL_STORAGE_KEY);
      if (isWallId(saved)) setWall(saved);
    } catch {
      // Private mode, disabled storage, or a blocked origin: stay on the default.
    }
  }, []);

  /* The loupe needs a real hover pointer and no reduced-motion request; both
     queries are watched because either can change while the viewer is open. */
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const fine = window.matchMedia(FINE_POINTER_QUERY);
    const reduced = window.matchMedia(REDUCED_MOTION_QUERY);
    const sync = () => setLensEnabled(fine.matches && !reduced.matches);
    sync();
    fine.addEventListener("change", sync);
    reduced.addEventListener("change", sync);
    return () => {
      fine.removeEventListener("change", sync);
      reduced.removeEventListener("change", sync);
    };
  }, []);

  const hideLens = useCallback(() => {
    const lens = lensRef.current;
    if (lens) lens.style.opacity = "0";
  }, []);

  /* Position/zoom are written straight to the node: a pointermove must not
     re-render the viewer 60 times a second. */
  const moveLens = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const lens = lensRef.current;
      const host = mediaRef.current;
      if (!lens || !host) return;
      const box = event.currentTarget.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return;
      const x = event.clientX - box.left;
      const y = event.clientY - box.top;
      if (x < 0 || y < 0 || x > box.width || y > box.height) {
        hideLens();
        return;
      }
      const hostBox = host.getBoundingClientRect();
      const radius = LENS_SIZE_PX / 2;
      lens.style.opacity = "1";
      lens.style.left = `${event.clientX - hostBox.left - radius}px`;
      lens.style.top = `${event.clientY - hostBox.top - radius}px`;
      lens.style.backgroundSize = `${box.width * LENS_ZOOM}px ${box.height * LENS_ZOOM}px`;
      /* The sampled point sits at the circle centre: circle centre (r, r) must
         land on (x*zoom, y*zoom) of the scaled still, so the background origin
         is r - x*zoom. */
      lens.style.backgroundPosition = `${radius - x * LENS_ZOOM}px ${radius - y * LENS_ZOOM}px`;
    },
    [hideLens],
  );

  /* Switch item, capability change, close and unmount all reset the loupe. */
  useEffect(() => {
    hideLens();
    return hideLens;
  }, [hideLens, lensEnabled, index]);

  const chooseWall = (next: WallId) => {
    setWall(next);
    try {
      window.localStorage.setItem(WALL_STORAGE_KEY, next);
    } catch {
      // A failed write only costs the preference; the wall still changed.
    }
  };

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
  const finish = WALLS[wall];

  return (
    <div
      className="lb-overlay"
      role="presentation"
      style={{ ...finish.vars, backgroundImage: finish.veil } as CSSProperties}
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
        <div ref={mediaRef} className="lb-media" style={{ position: "relative" }}>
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
              onPointerEnter={lensEnabled ? moveLens : undefined}
              onPointerMove={lensEnabled ? moveLens : undefined}
              onPointerLeave={lensEnabled ? hideLens : undefined}
            />
          ) : (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              key={item.id}
              src={still}
              alt={item.title ?? ""}
              width={item.width}
              height={item.height}
              onPointerEnter={lensEnabled ? moveLens : undefined}
              onPointerMove={lensEnabled ? moveLens : undefined}
              onPointerLeave={lensEnabled ? hideLens : undefined}
            />
          )}
          {lensEnabled ? (
            <div
              ref={lensRef}
              aria-hidden="true"
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                width: LENS_SIZE_PX,
                height: LENS_SIZE_PX,
                borderRadius: "50%",
                opacity: 0,
                pointerEvents: "none",
                backgroundImage: cssUrl(still),
                backgroundColor: "var(--color-ink-2)",
                backgroundRepeat: "no-repeat",
                boxShadow: "0 0 0 1px var(--color-bone), 0 18px 40px rgba(0, 0, 0, 0.45)",
                transition: "opacity 120ms ease-out",
              }}
            />
          ) : null}
        </div>

        <div className="lb-bar">
          <span>
            {label}
            {chip ? ` · ${chip}` : ""}
            {duration ? ` · ${duration}` : ""}
          </span>
          <span className="flex items-center gap-4">
            <span className="flex items-center gap-1" role="group" aria-label="展墙">
              {WALL_ORDER.map((id) => {
                const active = id === wall;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => chooseWall(id)}
                    aria-pressed={active}
                    className={`cursor-pointer border px-1.5 py-0.5 font-mono-label text-[10px] tracking-[0.08em] ${
                      active
                        ? "border-bone bg-bone text-ink"
                        : "border-hair text-bone-dim hover:border-bone-dim hover:text-bone"
                    }`}
                  >
                    {WALLS[id].label}
                  </button>
                );
              })}
            </span>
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
