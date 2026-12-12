import { formatDate } from "../format";

export type CanvasBox = { x: number; y: number; w: number; h: number };
export type CanvasPose = { x: number; y: number; scale: number };
export type CanvasSize = { w: number; h: number };
export type CanvasWork = CanvasBox & { id: string; region: string; index: number };
export type CanvasRegion = CanvasBox & { id: string; title: string };
type Item = { id: string; width: number; height: number; createdAt: number };
const gap = 18;
const inset = 32;
const titleHeight = 110;

/** Justified rows preserve every work's aspect ratio, including very wide panoramas. */
function island(items: { item: Item; index: number }[], id: string, width: number, factor: number) {
  const boxes: CanvasWork[] = [];
  let row: { item: Item; index: number; aspect: number }[] = [];
  let aspectSum = 0;
  let y = titleHeight;
  const height = 200 * factor;
  function flush() {
    const rowHeight = Math.min(height, (width - (row.length - 1) * gap) / aspectSum);
    let x = inset;
    for (const { item, index, aspect } of row) {
      boxes.push({ id: item.id, index, region: id, x, y, w: aspect * rowHeight, h: rowHeight });
      x += aspect * rowHeight + gap;
    }
    y += rowHeight + gap;
    row = [];
    aspectSum = 0;
  }
  for (const { item, index } of items) {
    const aspect = item.width > 0 && item.height > 0 ? item.width / item.height : 1;
    if (row.length && (aspectSum + aspect) * height + row.length * gap > width) flush();
    row.push({ item, index, aspect });
    aspectSum += aspect;
  }
  if (row.length) flush();
  return { boxes, w: Math.max(width + inset * 2, 1), h: y + inset - gap };
}

/** Variable-size islands occupy disjoint cells along an outward square spiral. */
export function canvasLayout(items: readonly Item[], coverIds: readonly string[], rowWidth = 1100) {
  const covers = new Set(coverIds);
  const byId = new Map(items.map((item, index) => [item.id, { item, index }]));
  const groups = new Map<string, { item: Item; index: number }[]>();
  const opening = coverIds.flatMap(id => byId.has(id) ? [byId.get(id)!] : []);
  if (opening.length) groups.set("cover", opening);
  for (const [index, item] of items.entries()) {
    if (covers.has(item.id)) continue;
    const month = formatDate(item.createdAt).slice(0, 7);
    const group = groups.get(month) ?? [];
    group.push({ item, index });
    groups.set(month, group);
  }
  const ordered = [...groups].sort(([a], [b]) => a === "cover" ? -1 : b === "cover" ? 1 : b.localeCompare(a));
  const islands = ordered.map(([id, entries]) => ({ id, ...island(entries, id, Math.max(640, rowWidth), id === "cover" ? 1.6 : 1) }));
  const cellWidth = Math.max(1, ...islands.map(entry => entry.w)) + 280;
  const cellHeight = Math.max(1, ...islands.map(entry => entry.h)) + 280;
  const regions: CanvasRegion[] = [];
  const works: CanvasWork[] = [];
  let gridX = 0;
  let gridY = 0;
  let dx = 1;
  let dy = 0;
  let run = 1;
  let steps = 0;
  let turns = 0;
  for (const entry of islands) {
    const x = gridX * cellWidth - entry.w / 2;
    const y = gridY * cellHeight - entry.h / 2;
    regions.push({ id: entry.id, title: entry.id === "cover" ? "开幕展" : entry.id.replace("-", " 年 ") + " 月", x, y, w: entry.w, h: entry.h });
    works.push(...entry.boxes.map(box => ({ ...box, x: box.x + x, y: box.y + y })));
    gridX += dx;
    gridY += dy;
    if (++steps === run) {
      [dx, dy] = [-dy, dx];
      steps = 0;
      if (++turns % 2 === 0) run++;
    }
  }
  const left = Math.min(0, ...regions.map(region => region.x));
  const top = Math.min(0, ...regions.map(region => region.y));
  return { regions, works, bounds: { x: left, y: top, w: Math.max(0, ...regions.map(region => region.x + region.w)) - left, h: Math.max(0, ...regions.map(region => region.y + region.h)) - top } };
}

export function zoomCanvasAt(pose: CanvasPose, point: { x: number; y: number }, scale: number): CanvasPose {
  const next = Math.max(.2, Math.min(2.5, scale));
  const ratio = next / pose.scale;
  return { x: point.x - (point.x - pose.x) * ratio, y: point.y - (point.y - pose.y) * ratio, scale: next };
}

export function canvasVisible(box: CanvasBox, pose: CanvasPose, size: CanvasSize) {
  return (box.x + box.w) * pose.scale + pose.x > -size.w && box.x * pose.scale + pose.x < size.w * 2 &&
    (box.y + box.h) * pose.scale + pose.y > -size.h && box.y * pose.scale + pose.y < size.h * 2;
}

export function fitCanvasBox(box: CanvasBox, size: CanvasSize): CanvasPose {
  const scale = Math.max(.2, Math.min(2.5, size.w * .78 / box.w, size.h * .72 / box.h));
  return { x: size.w / 2 - (box.x + box.w / 2) * scale, y: size.h / 2 - (box.y + box.h / 2) * scale, scale };
}
