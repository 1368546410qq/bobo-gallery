"use client";

import { useEffect, useRef, useState } from "react";
import type { WallItem } from "@/lib/query";
import { plateId } from "./plate-anchor";
import { usePlatePlayback } from "./use-plate-playback";
import { formatDims, formatBytes, kindChip, plateSpanStyle, specimenNo } from "./format";
import { ArtworkImage } from "./ArtworkImage";

export type PlateProps = {
  item: WallItem;
  /** 1-based rank of this plate in the wall, used for the accession number. */
  index: number;
  /** The first screenful loads eagerly; everything below waits for scroll. */
  eager: boolean;
  onOpen: () => void;
  onLike: (itemId: string) => void;
  /**
   * "natural" keeps the work's own aspect (justified wall). "cell" hands the box to
   * the surrounding grid and crops to fill it, which is what keeps an issue's
   * large/medium/small rhythm from leaving accidental holes. Full image lives in the
   * lightbox and on the detail page either way.
   */
  fit?: "natural" | "cell";
};

/** Attach the loop source only once a moving plate approaches the viewport. */
export function useNearViewport(enabled: boolean) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [near, setNear] = useState(enabled);
  useEffect(() => {
    if (near) return;
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "500px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [near]);
  return { ref, near };
}

/**
 * Two controls, never nested: the media is the button that opens the lightbox, and the
 * count chip in the top-right corner is a separate button that toggles the like. A like
 * can therefore never open the lightbox, and an open never counts as a like.
 */
export function Plate({ item, index, eager, onOpen, onLike, fit = "natural" }: PlateProps) {
  const name = item.title ?? item.originalName;
  const meta = `${specimenNo(index)} · ${formatDims(item.width, item.height)} · ${formatBytes(item.bytes)}`;
  const chip = kindChip(item.kind);
  const { loop } = item;
  const { ref, near } = useNearViewport(eager || !loop);
  const { videoRef, centerRef, setMouseInside } = usePlatePlayback(loop, near);

  return (
    <div
      id={plateId(item.id)}
      className="plate"
      style={plateSpanStyle(item.width, item.height)}
      onPointerEnter={loop ? (event) => { if (event.pointerType === "mouse") setMouseInside(true); } : undefined}
      onPointerLeave={loop ? (event) => { if (event.pointerType === "mouse") setMouseInside(false); } : undefined}
    >
      <button
        type="button"
        className="block w-full cursor-zoom-in border-0 bg-transparent p-0 text-left focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-vermilion"
        onClick={onOpen}
        aria-label={`${name}，${meta}，打开灯箱`}
      >
        <span
          ref={ref}
          className="plate-media"
          style={{
            ...(fit === "natural" ? { aspectRatio: `${item.width} / ${item.height}` } : {}),
            backgroundImage: item.blurDataUrl ? `url("${item.blurDataUrl}")` : undefined,
          }}
        >
          {/* The thumb stays visible until playback starts and returns when paused. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <ArtworkImage blurDataUrl={item.blurDataUrl}
            data-item-media={item.id}
            className="plate-img"
            src={item.thumb}
            alt=""
            width={item.width}
            height={item.height}
            loading={eager ? "eager" : "lazy"}
            decoding="async"
            fetchPriority={eager ? "high" : "auto"}
          />
          {loop && near ? (
            <>
              <span ref={centerRef} className="plate-center" aria-hidden />
              <video
                ref={videoRef}
                data-item-media={item.id}
                className="plate-img plate-loop"
                src={loop}
                poster={item.thumb}
                width={item.width}
                height={item.height}
                muted
                loop
                playsInline
                preload="none"
                aria-hidden
              />
            </>
          ) : null}
          {chip ? <span className="plate-kind">{chip}</span> : null}
          <span className="plate-label">
            <span className="plate-name">{name}</span>
            <span className="plate-meta">{meta}</span>
          </span>
        </span>
      </button>

      <button
        type="button"
        className={
          "absolute right-0 top-0 flex cursor-pointer items-center gap-1 border-0 bg-ink px-[5px] py-[4px] font-mono-label text-[10px] leading-none tracking-[0.02em] " +
          (item.likedByMe ? "text-vermilion" : "text-bone-dim hover:text-bone")
        }
        onClick={() => onLike(item.id)}
        aria-pressed={item.likedByMe}
        aria-label={`${item.likedByMe ? "取消赞" : "点赞"}，当前 ${item.likeCount} 个赞`}
        title={item.likedByMe ? "取消赞" : "点赞"}
      >
        <span aria-hidden>{item.likedByMe ? "♥" : "♡"}</span>
        <span>{item.likeCount}</span>
      </button>
    </div>
  );
}
