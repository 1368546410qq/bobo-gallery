"use client";

import type { WallItem } from "@/lib/query";
import { FilmRail } from "./FilmRail";
import { FocusFrame } from "./FocusFrame";
import { NamePlate } from "./NamePlate";

export type StageProps = {
  items: WallItem[];
  activeIndex: number;
  onSelect: (index: number) => void;
  onOpen: (index: number) => void;
};

/**
 * The three-column exhibit: navigation on the left, the work on the wall, the label
 * and its social surface on the right. Below 1024px the rail drops and the label
 * moves under the work, because three columns need room they do not have.
 */
export function Stage({ items, activeIndex, onSelect, onOpen }: StageProps) {
  const item = items[activeIndex];
  if (!item) return null;

  return (
    <section className="stage" aria-label="展厅">
      <FilmRail items={items} activeIndex={activeIndex} onSelect={onSelect} />
      <FocusFrame item={item} onOpen={() => onOpen(activeIndex)} />
      <NamePlate item={item} index={activeIndex} />
    </section>
  );
}
