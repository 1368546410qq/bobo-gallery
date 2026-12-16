export const layouts = { ring: "环幕", helix: "螺旋", sphere: "星穹", arc: "弧廊" } as const;
export type Layout = keyof typeof layouts;
export type Camera = { position: number; pitch: number; zoom: number };
export const DEG = Math.PI / 180;
export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
export const wrap = (position: number, count: number) => ((position % count) + count) % count;

// The camera travels in fractions of a work. Only item lookups wrap at either end.
export function offsetFrom(index: number, position: number, count: number) {
  const delta = index - position;
  return delta - Math.round(delta / count) * count;
}

// One extra slot on each side starts loading before a print becomes visible.
export function nearbyIndices(front: number, count: number) {
  const size = Math.min(count, 15);
  const first = front - Math.floor(size / 2);
  return Array.from({ length: size }, (_, i) => wrap(first + i, count));
}

export function visibility(offset: number, count: number) {
  if (count <= 1) return 1;
  const edge = Math.min(6, count / 2);
  const t = clamp((edge - Math.abs(offset)) / Math.min(1.6, edge * .44), 0, 1);
  return t * t * (3 - 2 * t);
}

// Each formation is a continuous path through the focus point at offset zero.
// Recycling happens on the invisible part of the path, never at the front.
export function cardPose(layout: Layout, offset: number) {
  let radius = 504, angle = offset * 30, y = 0, tilt = 0, setback = 0;
  if (layout === "helix") {
    radius = 430;
    angle = offset * .62 / DEG;
    y = offset * 54;
  } else if (layout === "sphere") {
    const latitude = 62 * Math.sin(offset * Math.PI / 2) * Math.min(1, Math.abs(offset) * .65);
    radius = 460 * Math.cos(latitude * DEG);
    y = 460 * Math.sin(latitude * DEG);
    tilt = -latitude;
  } else if (layout === "arc") {
    radius = 680;
    angle = offset * 14;
    setback = 456;
  }
  const x = Math.sin(angle * DEG) * radius, z = Math.cos(angle * DEG) * radius - setback;
  return { x, y, z, angle: layout === "arc" ? -angle * .72 : angle, tilt };
}
