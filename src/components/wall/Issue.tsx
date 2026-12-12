"use client";

import type { CSSProperties } from "react";
import type { WallItem } from "@/lib/query";
import { layoutIssue } from "./layout";
import { Plate } from "./Plate";
import { AnimatedTitle } from "@/components/site/AnimatedTitle";

export type IssueEntry = { item: WallItem; index: number };

export type IssueProps = {
  /** Anchor target for the left-edge index. */
  id: string;
  title: string;
  note: string;
  entries: IssueEntry[];
  issueIndex: number;
  eagerUntil: number;
  onOpen: (globalIndex: number) => void;
  onLike: (itemId: string) => void;
};

const COLUMN_COUNTS = [2, 6, 12] as const;

/** Apply each breakpoint's geometry without changing the order of the plates. */
export function Issue({ id, title, note, entries, issueIndex, eagerUntil, onOpen, onLike }: IssueProps) {
  const works = entries.map(({ item }) => item);
  const layouts = COLUMN_COUNTS.map((columns) => ({ columns, ...layoutIssue(works, issueIndex, columns) }));
  const gridStyle: Record<string, string> = {};
  const cellStyles: Record<string, string>[] = entries.map(() => ({}));

  for (const { columns, cells, rowSizes } of layouts) {
    gridStyle[`--issue-rows-${columns}`] = rowSizes.map((size) => `${(size * 100).toFixed(3)}cqw`).join(" ");
    cells.forEach(({ column, row, colSpan, rowSpan }, index) => {
      cellStyles[index]![`--issue-column-${columns}`] = `${column} / span ${colSpan}`;
      cellStyles[index]![`--issue-row-${columns}`] = `${row} / span ${rowSpan}`;
    });
  }

  return (
    <section id={id} className="issue scroll-mt-14" aria-label={title}>
      <header className="issue-head">
        <h2 className="issue-title"><AnimatedTitle text={title} /></h2>
        <span className="issue-rule" aria-hidden />
        <span className="issue-note">{note}</span>
      </header>

      <div className="issue-grid" style={gridStyle as CSSProperties}>
        {entries.map(({ item, index }, position) => (
          <div key={item.id} className="issue-cell" style={cellStyles[position] as CSSProperties}>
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
