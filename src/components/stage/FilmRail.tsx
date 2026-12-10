"use client";

import { useEffect, useRef } from "react";
import type { WallItem } from "@/lib/query";

export type FilmRailProps = {
  items: WallItem[];
  activeIndex: number;
  onSelect: (index: number) => void;
};

/** Only the plates around the focus are rendered: a 200-item rail would cost more than it gives. */
const WINDOW = 12;

export function FilmRail({ items, activeIndex, onSelect }: FilmRailProps) {
  const activeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [activeIndex]);

  const start = Math.max(0, activeIndex - WINDOW);
  const window = items.slice(start, activeIndex + WINDOW + 1);

  return (
    <nav aria-label="藏片导航" className="stage-rail no-bar">
      {window.map((item, offset) => {
        const index = start + offset;
        const active = index === activeIndex;
        return (
          <button
            key={item.id}
            ref={active ? activeRef : undefined}
            type="button"
            onClick={() => onSelect(index)}
            aria-current={active ? "true" : undefined}
            aria-label={`${item.title ?? item.originalName}，第 ${index + 1} 件`}
            className={`stage-rail-item${active ? " is-active" : ""}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={item.thumb} alt="" loading="lazy" width={item.width} height={item.height} />
            {active ? (
              <span className="stage-rail-name">{item.title ?? item.originalName}</span>
            ) : null}
          </button>
        );
      })}
    </nav>
  );
}
