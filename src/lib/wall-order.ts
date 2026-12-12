export const WALL_PAGE_SIZE = 24;
export const MAX_HOME_COVERS = 6;

export function pinWallCovers<T extends { id: string }>(items: T[], coverIds: readonly string[]): T[] {
  if (!coverIds.length) return items;
  const wanted = new Set(coverIds);
  const covers = new Map<string, T>();
  const rest: T[] = [];
  for (const item of items) {
    if (!wanted.has(item.id)) rest.push(item);
    else if (!covers.has(item.id)) covers.set(item.id, item);
  }
  return [...Array.from(wanted).flatMap((id) => {
    const cover = covers.get(id);
    return cover ? [cover] : [];
  }), ...rest];
}
