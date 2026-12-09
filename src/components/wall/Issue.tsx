"use client";

import type { WallItem } from "@/lib/query";
import { Plate } from "./Plate";

export type IssueEntry = { item: WallItem; index: number };

export type IssueProps = {
  /** Anchor target for the left-edge index. */
  id: string;
  title: string;
  note: string;
  entries: IssueEntry[];
  eagerUntil: number;
  onOpen: (globalIndex: number) => void;
  onLike: (itemId: string) => void;
};

/** Weight cycle that makes a 12-column row add up: 7+5, then 4+4+4. */
const WEIGHTS = ["a", "b", "c", "d", "e"] as const;

/**
 * One 期展: a dated heading, then works laid out on a repeating rhythm
 * (one large, one medium, three small) instead of an even field of equal tiles.
 */
export function Issue({ id, title, note, entries, eagerUntil, onOpen, onLike }: IssueProps) {
  return (
    <section id={id} className="issue scroll-mt-14" aria-label={title}>
      <header className="issue-head">
        <h2 className="issue-title">{title}</h2>
        <span className="issue-rule" aria-hidden />
        <span className="issue-note">{note}</span>
      </header>

      <div className="issue-grid">
        {entries.map(({ item, index }, position) => (
          <div key={item.id} className={`issue-cell w-${WEIGHTS[position % WEIGHTS.length]}`}>
            <Plate
              item={item}
              index={index}
              eager={index <= eagerUntil}
              onOpen={() => onOpen(index - 1)}
              onLike={onLike}
              fit="cell"
            />
          </div>
        ))}
      </div>
    </section>
  );
}
