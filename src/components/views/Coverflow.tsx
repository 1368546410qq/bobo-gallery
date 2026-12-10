"use client";

import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { usePrefersReducedMotion } from "@/lib/hooks/useReducedMotion";
import type { WallItem } from "@/lib/query";

export type CoverflowProps = {
  items: WallItem[];
  activeIndex: number;
  /** Fired when the centred work changes (wheel, drag, or a click on a side card). */
  onSelect: (index: number) => void;
  /** Fired when the centred work itself is clicked. */
  onOpen: (index: number) => void;
};

/* ---------- Geometry ----------
   CARD_WIDTH is relative to the stage (with a px cap so a wide viewport does not
   produce a billboard), so the strip never needs a measured container size and never
   overflows the page horizontally. SIDE_SHIFT_PCT is the horizontal travel of one
   distance step, as a percentage of the card itself. */
const CARD_WIDTH = "min(46%, 440px)";
const MAX_VISIBLE_DISTANCE = 2;
const SIDE_ROTATE_DEG = 45;
const SIDE_SCALE = 0.72;
const SCALE_FALLOFF = 0.78;
const SIDE_SHIFT_PCT = 52;
const SIDE_DEPTH_PX = 90;

/* ---------- Wheel rounds ----------
   One round (one item change) is WHEEL_STEP_PX of accumulated deltaY: a mouse notch
   is ~100px so one notch is one item, while a trackpad glide of 30px three times
   still only spends one round. accumulate -> trunc(delta / step) -> keep the remainder.
   The accumulator resets on direction reversal, at either end, and on unmount. */
const WHEEL_STEP_PX = 90;

/* ---------- Drag threshold ----------
   A release shorter than DRAG_STEP_PX (56px) settles back without changing the item;
   past it, every full 56px flings one item, capped at DRAG_MAX_STEPS so a wild swipe
   cannot skip the whole strip. Anything under CLICK_SLOP_PX (6px) is a click. */
const DRAG_STEP_PX = 56;
const DRAG_MAX_STEPS = 2;
const CLICK_SLOP_PX = 6;

const RETURN_TRANSITION = "transform 380ms cubic-bezier(0.16, 1, 0.3, 1)";
const CARD_TRANSITION =
  "transform 420ms cubic-bezier(0.16, 1, 0.3, 1), opacity 300ms linear";

const clampIndex = (value: number, total: number): number =>
  Math.min(Math.max(value, 0), Math.max(total - 1, 0));

/** Centre card faces the viewer; each further step recedes, turns away and shrinks. */
function cardTransform(distance: number): string {
  if (distance === 0) {
    return "translate(-50%, -50%) perspective(1600px) rotateY(0deg) scale(1)";
  }
  const steps = Math.min(Math.abs(distance), MAX_VISIBLE_DISTANCE);
  const dir = distance < 0 ? -1 : 1;
  const scale = SIDE_SCALE * SCALE_FALLOFF ** (steps - 1);
  const shift = dir * steps * SIDE_SHIFT_PCT;
  const depth = -steps * SIDE_DEPTH_PX;
  return (
    "translate(-50%, -50%) perspective(1600px) " +
    `translate3d(${shift}%, 0, ${depth}px) ` +
    `rotateY(${dir * SIDE_ROTATE_DEG}deg) scale(${scale.toFixed(3)})`
  );
}

function cardOpacity(distance: number): number {
  const steps = Math.abs(distance);
  if (steps === 0) return 1;
  if (steps > MAX_VISIBLE_DISTANCE) return 0;
  return steps === 1 ? 0.8 : 0.5;
}

/**
 * A horizontal film strip: the centred work is the exhibit, its neighbours wait
 * turned away at the edges of the frame. Wheel and drag both move the strip; only
 * this element listens for the wheel, and only when the gesture is vertical. Under
 * prefers-reduced-motion every transition is dropped (see `motion` below).
 */
export function Coverflow({ items, activeIndex, onSelect, onOpen }: CoverflowProps) {
  const reduced = usePrefersReducedMotion();
  const count = items.length;
  const current = clampIndex(activeIndex, count);
  const activeItem = count > 0 ? items[current] : null;

  const stageRef = useRef<HTMLDivElement | null>(null);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{ pointerId: number; startX: number } | null>(null);
  const suppressClickRef = useRef(false);
  const wheelAccumRef = useRef(0);

  /* The wheel listener is registered once, so it reads live props through a ref. */
  const latest = useRef({ current, count, onSelect });
  useEffect(() => {
    latest.current = { current, count, onSelect };
  }, [current, count, onSelect]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const onWheel = (event: WheelEvent) => {
      /* Horizontal intent belongs to the page; a pure vertical wheel is ours. */
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      const { current: active, count: total, onSelect: select } = latest.current;
      if (total < 2) return;

      if (Math.sign(event.deltaY) !== Math.sign(wheelAccumRef.current)) {
        wheelAccumRef.current = 0;
      }
      wheelAccumRef.current += event.deltaY;
      const rounds = Math.trunc(wheelAccumRef.current / WHEEL_STEP_PX);
      if (rounds === 0) {
        /* A round is still filling: hold the page still so the strip feels direct. */
        event.preventDefault();
        return;
      }

      const next = clampIndex(active + rounds, total);
      if (next === active) {
        /* At either end: hand the gesture back so the page scrolls normally. */
        wheelAccumRef.current = 0;
        return;
      }
      wheelAccumRef.current -= rounds * WHEEL_STEP_PX;
      event.preventDefault();
      select(next);
    };

    /* passive: false is required, otherwise preventDefault is ignored. */
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, []);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX };
    suppressClickRef.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setOffset(event.clientX - drag.startX);
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>, commit: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    const dx = event.clientX - drag.startX;
    if (Math.abs(dx) > CLICK_SLOP_PX) suppressClickRef.current = true;

    if (commit && Math.abs(dx) >= DRAG_STEP_PX && count > 1) {
      const raw = Math.trunc(dx / DRAG_STEP_PX);
      const steps = Math.max(-DRAG_MAX_STEPS, Math.min(DRAG_MAX_STEPS, raw));
      /* Dragging left (negative dx) pulls the strip left, so the next work centres. */
      const next = clampIndex(current - steps, count);
      if (next !== current) onSelect(next);
    }

    setDragging(false);
    if (reduced) {
      /* Reduced motion: snap back with no curve at all. */
      setOffset(0);
    } else {
      /* One frame later so the return transition is live before the value changes,
         which is what makes the release read as a damped settle instead of a jump. */
      requestAnimationFrame(() => setOffset(0));
    }
  };

  const handleItemClick = (index: number) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (index === current) onOpen(index);
    else onSelect(index);
  };

  /* Reduced motion drops every transition; the 3D placement itself stays, because it
     is layout, not animation. Wheel rounds and drag thresholds are unchanged. */
  const motion = {
    card: reduced ? "none" : CARD_TRANSITION,
    track: dragging || reduced ? "none" : RETURN_TRANSITION,
  };

  return (
    <div
      ref={stageRef}
      className="relative w-full select-none overflow-x-clip"
      style={{ touchAction: "pan-y" }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(event) => endDrag(event, true)}
      onPointerCancel={(event) => endDrag(event, false)}
    >
      {/* Keeps the stage height equal to the centred work without measuring anything. */}
      <div
        aria-hidden
        className="mx-auto"
        style={{
          width: CARD_WIDTH,
          aspectRatio: activeItem
            ? `${activeItem.width} / ${activeItem.height}`
            : "16 / 9",
          visibility: "hidden",
        }}
      />

      <div
        className={dragging ? "absolute inset-0 cursor-grabbing" : "absolute inset-0 cursor-grab"}
        style={{
          transform: `translate3d(${offset}px, 0, 0)`,
          transition: motion.track,
        }}
      >
        {items.map((item, index) => {
          const distance = index - current;
          const shown = Math.abs(distance) <= MAX_VISIBLE_DISTANCE;
          const name = item.title ?? item.originalName;
          /* Only the centre and its two neighbours get a live loop; the rest use the
             derived thumb so a long strip does not decode five videos at once. */
          const playable = item.loop !== null && Math.abs(distance) <= 1;

          return (
            <button
              key={item.id}
              type="button"
              className="absolute left-1/2 top-1/2 m-0 border-0 bg-transparent p-0 text-left focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-vermilion"
              style={{
                width: CARD_WIDTH,
                transform: cardTransform(distance),
                opacity: cardOpacity(distance),
                zIndex: 30 - Math.abs(distance),
                pointerEvents: shown ? "auto" : "none",
                transition: motion.card,
                /* Permanent, not left over: at most five cards exist and the strip is
                   the page main interaction, so the promoted layers stay bounded. */
                willChange: "transform",
              }}
              tabIndex={shown ? 0 : -1}
              aria-hidden={shown ? undefined : true}
              aria-label={
                distance === 0 ? `${name}，居中，打开灯箱` : `${name}，切换到这件`
              }
              onClick={() => handleItemClick(index)}
            >
              <span
                className="relative block overflow-hidden border border-hair bg-ink-2"
                style={{
                  aspectRatio: `${item.width} / ${item.height}`,
                  backgroundImage: item.blurDataUrl ? `url("${item.blurDataUrl}")` : undefined,
                  backgroundSize: "cover",
                }}
              >
                {playable ? (
                  <video
                    className="h-full w-full object-cover"
                    src={item.loop ?? undefined}
                    poster={item.thumb}
                    autoPlay
                    muted
                    loop
                    playsInline
                    preload="metadata"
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
                  />
                )}
              </span>
              <span
                className={
                  "mt-2 block truncate " +
                  (distance === 0
                    ? "font-serif-cn text-sm text-bone"
                    : "font-mono-label text-[10px] text-bone-dim")
                }
              >
                {name}
              </span>
            </button>
          );
        })}
      </div>

      {count === 0 ? (
        <p className="absolute inset-x-0 top-1/3 text-center font-mono-label text-[10px] text-bone-dim">
          这里还没有东西
        </p>
      ) : null}
    </div>
  );
}
