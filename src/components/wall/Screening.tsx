"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type CSSProperties } from "react";
import type { WallIndexItem, WallItem } from "@/lib/query";
import { Crossfade } from "./Crossfade";
import { specimenNo } from "./format";
import type { WallFilter } from "./wall-context";
import { ArtworkImage } from "./ArtworkImage";

type ScreeningItem = WallIndexItem & Pick<WallItem, "preview" | "loop" | "durationMs" | "blurDataUrl">;
type ScreeningResponse = {
  items: WallIndexItem[];
  works: (Pick<WallItem, "id" | "preview" | "loop" | "durationMs" | "blurDataUrl">)[];
};

export default function Screening({ filter, startId, onExit }: {
  filter?: WallFilter;
  startId?: string;
  onExit: (itemId?: string) => void;
}) {
  const [items, setItems] = useState<ScreeningItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [currentId, setCurrentId] = useState<string | undefined>(startId);
  const [order, setOrder] = useState<string[]>([]);
  const [shuffled, setShuffled] = useState(false);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(true);
  const [reduced, setReduced] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [seconds, setSeconds] = useState(8);
  const [media, setMedia] = useState<{ id: string; ready: boolean; failed: boolean; duration: number | null } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remaining = useRef<{ id: string; duration: number; ms: number }>({ id: "", duration: 0, ms: 0 });
  const fullscreenSeen = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ view: "screening" });
    if (filter?.tag) params.set("tag", filter.tag);
    if (filter?.q) params.set("q", filter.q);
    if (filter?.sort) params.set("sort", filter.sort);
    if (filter?.collectionSlug) params.set("collection", filter.collectionSlug);
    setFailed(false);
    fetch(`/api/items/index?${params}`, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error("screening request failed");
        return response.json() as Promise<ScreeningResponse>;
      })
      .then(({ items: index, works }) => {
        if (controller.signal.aborted) return;
        const mediaById = new Map(works.map(work => [work.id, work]));
        const slides = index.flatMap(item => {
          const work = mediaById.get(item.id);
          return work ? [{ ...item, preview: work.preview, loop: work.loop, durationMs: work.durationMs, blurDataUrl: work.blurDataUrl }] : [];
        });
        setItems(slides);
        setOrder(slides.map(item => item.id));
        setCurrentId(slides.some(item => item.id === startId) ? startId : slides[0]?.id);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [filter?.tag, filter?.q, filter?.sort, filter?.collectionSlug, startId, attempt]);

  const byId = useMemo(() => new Map(items?.map(item => [item.id, item]) ?? []), [items]);
  const position = Math.max(0, order.indexOf(currentId ?? ""));
  const item = currentId ? byId.get(currentId) : undefined;
  const next = byId.get(order[(position + 1) % order.length]);
  const playing = !paused && visible;
  const moving = Boolean(item?.loop);
  const state = media?.id === item?.id ? media : null;

  const step = useCallback((delta: number) => {
    if (!order.length) return;
    const current = Math.max(0, order.indexOf(currentId ?? ""));
    setCurrentId(order[(current + delta + order.length) % order.length]);
  }, [order, currentId]);

  const toggleShuffle = useCallback(() => {
    if (!items) return;
    const ids = items.map(entry => entry.id);
    if (!shuffled) {
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [ids[i], ids[j]] = [ids[j], ids[i]];
      }
    }
    setOrder(ids);
    setShuffled(!shuffled);
  }, [items, shuffled]);

  const showControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      if (!rootRef.current?.querySelector(".screening-controls :focus-visible")) setControlsVisible(false);
    }, 2000);
  }, []);

  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault(); event.stopImmediatePropagation(); onExit(currentId); return;
    }
    if (event.key === "Tab") {
      const controls = [...(rootRef.current?.querySelectorAll<HTMLElement>("button:not([disabled]), select:not([disabled])") ?? [])];
      if (controls.length) {
        event.preventDefault(); event.stopImmediatePropagation(); showControls();
        const current = controls.indexOf(document.activeElement as HTMLElement);
        const next = current < 0 ? (event.shiftKey ? controls.length - 1 : 0)
          : (current + (event.shiftKey ? -1 : 1) + controls.length) % controls.length;
        controls[next].focus();
      }
      return;
    }
    if (event.target instanceof HTMLSelectElement || (event.key === " " && event.target instanceof HTMLButtonElement)) return;
    if (event.key === " " || event.key === "ArrowLeft" || event.key === "ArrowRight" || event.key.toLowerCase() === "s") {
      event.preventDefault(); event.stopImmediatePropagation(); showControls();
      if (event.key === " ") setPaused(value => !value);
      else if (event.key === "ArrowLeft") step(-1);
      else if (event.key === "ArrowRight") step(1);
      else toggleShuffle();
    }
  });
  const handleFullscreen = useEffectEvent(() => {
    if (document.fullscreenElement) fullscreenSeen.current = true;
    else if (fullscreenSeen.current) onExit(currentId);
  });

  useEffect(() => {
    const root = rootRef.current;
    root?.focus({ preventScroll: true });
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => setReduced(motion.matches);
    const syncVisibility = () => setVisible(!document.hidden);
    const fullscreen = () => handleFullscreen();
    const key = (event: KeyboardEvent) => handleKey(event);
    fullscreenSeen.current = Boolean(document.fullscreenElement);
    syncMotion(); syncVisibility(); showControls();
    motion.addEventListener("change", syncMotion);
    document.addEventListener("visibilitychange", syncVisibility);
    document.addEventListener("fullscreenchange", fullscreen);
    window.addEventListener("keydown", key, true);
    return () => {
      document.body.style.overflow = oldOverflow;
      motion.removeEventListener("change", syncMotion);
      document.removeEventListener("visibilitychange", syncVisibility);
      document.removeEventListener("fullscreenchange", fullscreen);
      window.removeEventListener("keydown", key, true);
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [onExit, showControls]);

  useEffect(() => {
    if (!visible || !("wakeLock" in navigator)) return;
    let cancelled = false;
    let lock: WakeLockSentinel | undefined;
    void navigator.wakeLock.request("screen").then(value => {
      if (cancelled) void value.release();
      else lock = value;
    }).catch(() => {});
    return () => { cancelled = true; if (lock) void lock.release(); };
  }, [visible]);

  useEffect(() => {
    if (!next) return;
    const image = new Image();
    image.src = next.preview ?? next.thumb;
    return () => { image.src = ""; };
  }, [next]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !moving) return;
    let cancelled = false;
    if (playing) void video.play().catch(() => {
      if (!cancelled && item) setMedia(current => ({ id: item.id, duration: null, ...(current?.id === item.id ? current : {}), failed: true, ready: true }));
    });
    else video.pause();
    return () => { cancelled = true; video.pause(); };
  }, [item?.id, moving, playing]);

  useEffect(() => {
    if (!item || !state?.ready || (moving && !state.failed)) return;
    const duration = seconds * 1000;
    if (remaining.current.id !== item.id || remaining.current.duration !== duration) {
      remaining.current = { id: item.id, duration, ms: duration };
    }
    if (!playing) return;
    const started = performance.now();
    const timer = setTimeout(() => step(1), remaining.current.ms);
    return () => { clearTimeout(timer); remaining.current.ms = Math.max(0, remaining.current.ms - (performance.now() - started)); };
  }, [item?.id, state?.ready, state?.failed, moving, playing, seconds, step]);

  const updateMedia = (id: string, change: Partial<NonNullable<typeof media>>) => {
    setMedia(previous => ({ id, ready: false, failed: false, duration: null, ...(previous?.id === id ? previous : {}), ...change }));
  };
  const duration = moving ? state?.duration ?? item?.durationMs ?? 8000 : seconds * 1000;
  const slide = item ? { id: item.id, image: item.preview ?? item.thumb, item } : null;

  return <div ref={rootRef} className={`screening${controlsVisible ? "" : " screening-idle"}`} role="dialog" aria-modal="true" aria-label="放映厅"
    tabIndex={-1} onPointerMove={event => { if (event.pointerType === "mouse") showControls(); }}
    onPointerDown={event => { if (event.pointerType === "touch") showControls(); }}>
    {!items && !failed ? <p role="status">正在读取作品…</p> : null}
    {failed ? <div role="alert">取件失败 <button type="button" onClick={() => setAttempt(value => value + 1)}>重试</button></div> : null}
    {items && !items.length ? <p>当前筛选没有作品</p> : null}
    {slide ? <Crossfade slide={slide} reduced={reduced}>{(entry, active) =>
      <span className="screening-media" data-playing={active && playing} style={{ "--screening-duration": `${Math.max(1, duration)}ms` } as CSSProperties}>
        {entry.item.loop && active ? <video key={entry.id} ref={videoRef} src={entry.item.loop} poster={entry.image} muted playsInline preload="auto"
          onLoadedData={() => updateMedia(entry.id, { ready: true })}
          onLoadedMetadata={event => updateMedia(entry.id, { duration: Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration * 1000 : null })}
          onEnded={event => {
            if (order.length > 1) step(1);
            else { event.currentTarget.currentTime = 0; if (playing) void event.currentTarget.play().catch(() => {}); }
          }} onError={() => updateMedia(entry.id, { ready: true, failed: true })} />
          : <ArtworkImage blurDataUrl={entry.item.blurDataUrl} src={entry.image} alt={entry.item.name} onLoad={active ? () => updateMedia(entry.id, { ready: true }) : undefined}
            onError={active ? () => updateMedia(entry.id, { ready: true, failed: true }) : undefined} />}
      </span>
    }</Crossfade> : null}
    <div className="screening-information" aria-live="polite">
      {item ? `${specimenNo(item.index)} · ${item.name} · ${String(position + 1).padStart(2, "0")} / ${order.length}` : "放映厅"}
    </div>
    <div className="screening-controls" role="group" aria-label="放映控制" onFocus={showControls}>
      <button type="button" onClick={() => step(-1)} aria-label="上一件">←</button>
      <button type="button" onClick={() => setPaused(value => !value)}>{paused ? "继续" : "暂停"}</button>
      <button type="button" onClick={() => step(1)} aria-label="下一件">→</button>
      <button type="button" onClick={toggleShuffle} aria-pressed={shuffled}>随机</button>
      <label>静图 <select value={seconds} onChange={event => setSeconds(Number(event.target.value))} aria-label="静图停留时间">
        <option value={4}>4 秒</option><option value={8}>8 秒</option><option value={15}>15 秒</option>
      </select></label>
      <button type="button" onClick={() => onExit(currentId)}>退出</button>
    </div>
  </div>;
}
