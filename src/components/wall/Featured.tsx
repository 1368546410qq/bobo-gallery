"use client";

import { useEffect, useRef } from "react";
import type { WallItem } from "@/lib/query";
import { plateId } from "./plate-anchor";
import { formatBytes, formatDate, formatDims, kindName, specimenNo } from "./format";
import { ArtworkImage } from "./ArtworkImage";

export type FeaturedProps = {
  item: WallItem;
  onOpen: () => void;
};

/**
 * The issue cover: one work given the whole first screen, so the wall opens on a
 * statement instead of a contact sheet. Moving plates keep moving here.
 */
export function Featured({ item, onOpen }: FeaturedProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    function sync() {
      if (motion.matches) video?.pause();
      else if (video) void video.play().catch(() => {});
    }
    sync();
    motion.addEventListener("change", sync);
    return () => {
      motion.removeEventListener("change", sync);
      video.pause();
    };
  }, [item.loop]);
  const name = item.title ?? item.originalName;
  const meta = `${specimenNo(1)} · ${formatDims(item.width, item.height)} · ${formatBytes(item.bytes)} · 收录 ${formatDate(item.createdAt)}`;

  return (
    <section id={plateId(item.id)} className="feature" aria-label="本期封面">
      <button type="button" className="feature-hit" onClick={onOpen} aria-label={`${specimenNo(1)}，打开灯箱`}>
        <span
          className="feature-media"
          style={{ aspectRatio: `${item.width} / ${item.height}` }}
        >
          {item.loop ? (
            <video
              data-item-media={item.id}
              className="feature-img"
              src={item.loop}
              poster={item.thumb}
              ref={videoRef}
              muted
              loop
              playsInline
              preload="auto"
              aria-hidden
            />
          ) : (
            /* eslint-disable-next-line @next/next/no-img-element */
            <ArtworkImage blurDataUrl={item.blurDataUrl}
              data-item-media={item.id}
              className="feature-img"
              src={item.preview ?? item.thumb}
              alt=""
              width={item.width}
              height={item.height}
              fetchPriority="high"
              decoding="async"
            />
          )}
          <span className="feature-scrim" aria-hidden />
          <span className="feature-caption">
            <span className="feature-kicker">本期封面 · {kindName(item.kind)}</span>
            <span className="feature-no">{name}</span>
            <span className="feature-meta">{meta}</span>
          </span>
        </span>
      </button>
    </section>
  );
}
