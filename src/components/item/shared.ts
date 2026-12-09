import { formatDate } from "@/components/wall/format";

/**
 * Mirror of the server action envelope. Declared locally so client components never
 * reach into the "use server" module for a type.
 */
export type ActionState = {
  ok: boolean;
  message: string;
  /** True when the visitor must claim a name before this write can work. */
  needsName?: boolean;
};

export type CommentView = {
  id: string;
  authorName: string;
  body: string;
  /** Formatted on the server so server HTML and hydration always agree. */
  timeLabel: string;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Coarse "how long ago" for comment metadata; month-old threads fall back to the date. */
export function relativeTime(timestamp: number, now: number): string {
  const elapsed = Math.max(now - timestamp, 0);
  if (elapsed < MINUTE) return "刚刚";
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} 分钟前`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} 小时前`;
  if (elapsed < 30 * DAY) return `${Math.floor(elapsed / DAY)} 天前`;
  return formatDate(timestamp);
}
