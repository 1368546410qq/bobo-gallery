"use client";

import { useDominantColor } from "@/lib/hooks/useDominantColor";
import { usePrefersReducedMotion } from "@/lib/hooks/useReducedMotion";
import { useTilt } from "@/lib/hooks/useTilt";
import type { WallItem } from "@/lib/query";

export type FocusFrameProps = {
  item: WallItem;
  onOpen: () => void;
};

export function FocusFrame({ item, onOpen }: FocusFrameProps) {
  const reduced = usePrefersReducedMotion();
  const color = useDominantColor(item.preview ?? item.thumb);
  const tilt = useTilt(!reduced);

  return (
    <div className="stage-focus">
      {/* One radial wash instead of a blurred image: a 90px gaussian is a GPU tax we do not pay. */}
      <span
        aria-hidden
        className="stage-glow"
        style={{
          background: color
            ? `radial-gradient(closest-side, ${color} 0%, transparent 72%)`
            : undefined,
        }}
      />

      <button
        type="button"
        onClick={onOpen}
        className="stage-frame"
        aria-label={`${item.title ?? item.originalName}，打开灯箱`}
        {...tilt}
      >
        {item.loop ? (
          <video
            className="stage-media"
            src={item.loop}
            poster={item.preview ?? item.thumb}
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
            className="stage-media"
            src={item.preview ?? item.thumb}
            alt=""
            width={item.width}
            height={item.height}
            fetchPriority="high"
            decoding="async"
          />
        )}
      </button>
    </div>
  );
}
