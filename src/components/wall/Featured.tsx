"use client";

import type { WallItem } from "@/lib/query";
import { plateId } from "./plate-anchor";
import { formatBytes, formatDate, formatDims, kindName, specimenNo } from "./format";

export type FeaturedProps = {
  item: WallItem;
  onOpen: () => void;
};

/**
 * The issue cover: one work given the whole first screen, so the wall opens on a
 * statement instead of a contact sheet. Moving plates keep moving here.
 */
export function Featured({ item, onOpen }: FeaturedProps) {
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
              className="feature-img"
              src={item.loop}
              poster={item.thumb}
              autoPlay
              muted
              loop
              playsInline
              preload="auto"
              aria-hidden
            />
          ) : (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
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