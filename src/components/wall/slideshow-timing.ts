export function slideDuration(moving: boolean, estimated?: number | null, measured?: number | null): number {
  if (!moving) return 6000;
  const duration = [measured, estimated].find((value) => typeof value === "number" && Number.isFinite(value) && value > 0);
  return Math.min(15000, Math.max(4000, duration ?? 6000));
}
