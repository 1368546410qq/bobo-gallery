export const DEFAULT_WALL_VIEW = "issues";

export function resolveWallView(
  registered: readonly string[],
  requested: string | null,
  remembered: string | null = null,
): string {
  const candidate = requested ?? remembered;
  return candidate && registered.includes(candidate) ? candidate : DEFAULT_WALL_VIEW;
}
