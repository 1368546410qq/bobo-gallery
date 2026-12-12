export type HallWorkBox = { left: number; width: number };
const clamp = (value: number, maximum: number) => Math.max(0, Math.min(value, maximum));

export function hallOffset(scrollY: number, top: number, travel: number) {
  return clamp(scrollY - top, travel);
}

export function hallPosition(work: HallWorkBox, viewportWidth: number, travel: number) {
  return clamp(work.left + work.width / 2 - viewportWidth / 2, travel);
}

export function nearestHallWork(works: readonly HallWorkBox[], offset: number, viewportWidth: number) {
  let nearest = -1;
  let distance = Infinity;
  works.forEach((work, index) => {
    const next = Math.abs(work.left + work.width / 2 - offset - viewportWidth / 2);
    if (next < distance) { nearest = index; distance = next; }
  });
  return nearest;
}
