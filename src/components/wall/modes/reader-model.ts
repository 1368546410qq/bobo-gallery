import { formatDate } from "../format";

type Item = { id: string; createdAt: number };
export type ReaderPage = { kind: "chapter"; month: string; count: number } | { kind: "work"; id: string; position: number };
const monthOf = (item: Item) => formatDate(item.createdAt).slice(0, 7);

export function readerPages(items: readonly Item[], covers: readonly string[], index = items): ReaderPage[] {
  const coverIds = new Set(covers);
  const counts = new Map<string, number>();
  const seen = new Set<string>();
  const pages: ReaderPage[] = [];
  for (const entry of index) {
    if (coverIds.has(entry.id)) continue;
    const month = monthOf(entry);
    counts.set(month, (counts.get(month) ?? 0) + 1);
  }
  items.forEach((item, position) => {
    if (!coverIds.has(item.id)) {
      const month = monthOf(item);
      if (!seen.has(month)) {
        seen.add(month);
        pages.push({ kind: "chapter", month, count: counts.get(month) ?? 1 });
      }
    }
    pages.push({ kind: "work", id: item.id, position });
  });
  return pages;
}

export function readerPreviewRange(position: number, length: number): number[] {
  const first = Math.max(0, position - 2);
  return Array.from({ length: Math.max(0, Math.min(length, position + 3) - first) }, (_, offset) => first + offset);
}
