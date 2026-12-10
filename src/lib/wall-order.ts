export const WALL_PAGE_SIZE = 24;

export function pinWallCover<T extends { id: string }>(items: T[], coverId: string | null): T[] {
  if (!coverId || items[0]?.id === coverId) return items;
  const cover = items.find(({ id }) => id === coverId);
  return cover ? [cover, ...items.filter(({ id }) => id !== coverId)] : items;
}
