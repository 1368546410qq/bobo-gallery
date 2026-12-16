"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { WallItem } from "@/lib/query";
import { Crossfade } from "./Crossfade";
import { formatDate, specimenNo } from "./format";
import { plateId, wallHeaderHeight } from "./plate-anchor";
import { slideDuration } from "./slideshow-timing";
import { ArtworkImage } from "./ArtworkImage";

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  return reduced;
}

export function OpeningExhibition({ covers, activeId, onSelect, onOpen, lightboxOpen }: {
  covers: readonly WallItem[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onOpen: (index: number) => void;
  lightboxOpen: boolean;
}) {
  const slides = useMemo(() => covers.map((item) => ({
    id: item.id, item, image: item.preview ?? item.thumb,
  })), [covers]);
  const index = Math.max(0, slides.findIndex(({ id }) => id === activeId));
  const slide = slides[index]!;
  const next = slides[(index + 1) % slides.length]!;
  const sectionRef = useRef<HTMLElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const progressRef = useRef<HTMLSpanElement>(null);
  const clockRef = useRef<Animation | null>(null);
  const pausedRef = useRef(true);
  const advanceRef = useRef(() => {});
  const [inView, setInView] = useState(false);
  const [visible, setVisible] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [media, setMedia] = useState({ id: slide.id, duration: null as number | null, ready: false });
  if (media.id !== slide.id) setMedia({ id: slide.id, duration: null, ready: false });
  const reduced = useReducedMotion();
  const paused = reduced || !visible || !inView || hovered || focused || lightboxOpen;
  const moving = Boolean(slide.item.loop);
  const duration = slideDuration(moving, slide.item.durationMs, media.duration);
  const clockPaused = paused || (moving && !media.ready);
  const count = String(slides.length).padStart(2, "0");

  useEffect(() => {
    const element = sectionRef.current;
    if (!element) return;
    let observer: IntersectionObserver;
    const observe = () => {
      observer?.disconnect();
      observer = new IntersectionObserver(([entry]) => setInView(Boolean(entry?.isIntersecting)), {
        rootMargin: `-${wallHeaderHeight()}px 0px 0px`,
      });
      observer.observe(element);
    };
    observe();
    const header = document.getElementById("home-header");
    const resize = new ResizeObserver(observe);
    if (header) resize.observe(header);
    const sync = () => setVisible(!document.hidden);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      resize.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  useLayoutEffect(() => {
    advanceRef.current = () => onSelect(next.id);
  }, [next.id, onSelect]);

  useLayoutEffect(() => {
    const progress = progressRef.current;
    if (!progress || reduced) return;
    const clock = progress.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], {
      duration, fill: "forwards",
    });
    clockRef.current = clock;
    if (pausedRef.current) clock.pause();
    clock.onfinish = () => advanceRef.current();
    return () => {
      clock.onfinish = null;
      clock.cancel();
      clockRef.current = null;
    };
  }, [slide.id, duration, reduced]);

  useLayoutEffect(() => {
    pausedRef.current = clockPaused;
    const clock = clockRef.current;
    if (clockPaused) clock?.pause();
    else if (clock?.playState !== "finished") clock?.play();
  }, [slide.id, clockPaused, duration]);

  useLayoutEffect(() => {
    const video = videoRef.current;
    if (!video || paused) return;
    // Metadata for the server-rendered first frame may arrive before hydration.
    if (Number.isFinite(video.duration)) {
      setMedia((current) => ({ ...current, duration: video.duration * 1000 }));
    }
    if (!video.ended) void video.play().catch(() => {});
    return () => video.pause();
  }, [slide.id, paused]);

  useEffect(() => {
    if (!moving || paused || media.ready) return;
    // Missing media or autoplay policies must not stall the rest of the exhibition.
    const timer = window.setTimeout(() => setMedia((current) => ({ ...current, ready: true })), 2000);
    return () => window.clearTimeout(timer);
  }, [slide.id, moving, paused, media.ready]);

  function move(delta: number) {
    onSelect(slides[(index + delta + slides.length) % slides.length]!.id);
  }

  return (
    <section ref={sectionRef} id={plateId(slide.id)} className="feature opening-exhibition" aria-label="开幕展"
      data-paused={clockPaused} onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovered(true); }}
      onPointerLeave={(event) => { if (event.pointerType === "mouse") setHovered(false); }}
      onFocus={(event) => { if (event.target.matches(":focus-visible")) setFocused(true); }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        move(event.key === "ArrowLeft" ? -1 : 1);
      }}>
      <button type="button" className="feature-hit exhibit-hit" aria-label={`${specimenNo(index + 1)}，${slide.item.title ?? slide.item.originalName}，打开灯箱`}
        onClick={(event) => { if (event.detail === 0 || !swiped.current) onOpen(index); swiped.current = false; }}
        onPointerDown={(event) => {
          swiped.current = false;
          if (event.pointerType === "touch") touch.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerCancel={() => { touch.current = null; }}
        onPointerUp={(event) => {
          const start = touch.current;
          touch.current = null;
          if (!start || event.pointerType !== "touch") return;
          const dx = event.clientX - start.x;
          if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(event.clientY - start.y)) return;
          swiped.current = true;
          move(dx < 0 ? 1 : -1);
        }}>
        <Crossfade slide={slide} next={next} reduced={reduced}>{({ item, image }, active) => (
          <>
            {item.blurDataUrl ? <span className="exhibit-backdrop" style={{ backgroundImage: `url(${JSON.stringify(item.blurDataUrl)})` }} aria-hidden /> : null}
            <span className="exhibit-media" style={active ? { "--exhibit-duration": `${duration}ms` } as CSSProperties : undefined}>
              {item.loop ? (
                <video ref={active ? videoRef : undefined} className="exhibit-img" src={active && reduced ? undefined : item.loop} poster={image}
                  muted playsInline preload={active ? "auto" : "none"} aria-hidden
                  data-item-media={active ? item.id : undefined}
                  onPlaying={active ? (event) => {
                    const duration = event.currentTarget.duration * 1000;
                    setMedia((current) => ({ ...current, duration, ready: true }));
                  } : undefined}
                  onError={active ? () => setMedia((current) => ({ ...current, ready: true })) : undefined}
                  onLoadedMetadata={active ? (event) => {
                    const duration = event.currentTarget.duration * 1000;
                    setMedia((current) => ({ ...current, duration }));
                  } : undefined} />
              ) : (
                <ArtworkImage blurDataUrl={item.blurDataUrl} className="exhibit-img" src={image} alt="" width={item.width} height={item.height}
                  data-item-media={active ? item.id : undefined} decoding="async" />
              )}
            </span>
            <span className="feature-scrim" aria-hidden />
            {active ? <span className="feature-caption exhibit-caption">
              <span className="feature-kicker">开幕展 {String(index + 1).padStart(2, "0")} / {count}</span>
              <span className="feature-no">{item.title ?? item.originalName}</span>
              <span className="feature-meta">{specimenNo(index + 1)} · {formatDate(item.createdAt)}</span>
            </span> : null}
          </>
        )}</Crossfade>
      </button>
      <div className="exhibit-progress" role="group" aria-label="开幕展进度">
        {slides.map(({ id, item }, i) => (
          <button type="button" key={id} aria-label={`第 ${i + 1} 张，${item.title ?? item.originalName}`}
            aria-current={index === i ? "true" : undefined} onClick={() => onSelect(id)}>
            <span className="exhibit-track" aria-hidden>
              <span ref={index === i ? progressRef : undefined} className="exhibit-fill" data-filled={i < index} />
            </span>
          </button>
        ))}
      </div>
      {reduced ? <div className="exhibit-manual" role="group" aria-label="开幕展切换">
        <button type="button" onClick={() => move(-1)}>上一张</button>
        <button type="button" onClick={() => move(1)}>下一张</button>
      </div> : null}
    </section>
  );
}
