import type { WallIndexItem } from "@/lib/query";
import { formatDate } from "./format";

export type IndexGroup = { key: string; label: string; items: WallIndexItem[] };
export type PlateBox = { id: string; index: number; top: number; bottom: number; left: number; right: number };

export function groupIndexByMonth(entries: WallIndexItem[], featuredId: string | null): IndexGroup[] {
  const months = new Map<string, IndexGroup>();
  let feature: IndexGroup | undefined;
  for (const item of entries) {
    if (item.id === featuredId) {
      feature = { key: "cover", label: "封面", items: [item] };
      continue;
    }
    const key = formatDate(item.createdAt).slice(0, 7);
    const group = months.get(key);
    if (group) group.items.push(item);
    else months.set(key, { key, label: key.slice(2).replace("-", "."), items: [item] });
  }
  return feature ? [feature, ...months.values()] : [...months.values()];
}

export function nearestIndexItem(boxes: Iterable<PlateBox>, viewport: { top: number; bottom: number; width: number }) {
  const centerY = (viewport.top + viewport.bottom) / 2;
  const centerX = viewport.width / 2;
  let nearest: PlateBox | undefined;
  let bestDistance = Infinity;
  for (const box of boxes) {
    if (box.bottom <= viewport.top || box.top >= viewport.bottom) continue;
    const dx = (box.left + box.right) / 2 - centerX;
    const dy = (box.top + box.bottom) / 2 - centerY;
    const distance = dx * dx + dy * dy;
    if (distance < bestDistance || (distance === bestDistance && box.index < nearest!.index)) {
      nearest = box;
      bestDistance = distance;
    }
  }
  return nearest?.id ?? null;
}
