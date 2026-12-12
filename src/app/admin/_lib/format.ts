import type { ItemKind, ItemStatus } from "../../../lib/db/schema";

export const STATUS_LABEL: Record<ItemStatus, string> = {
  pending: "待审",
  approved: "已通过",
  rejected: "已驳回",
  hidden: "已隐藏",
  failed: "处理失败",
};

export const KIND_LABEL: Record<ItemKind, string> = {
  image: "图片",
  gif: "GIF",
  video: "视频",
};

export const ACTION_LABEL: Record<string, string> = {
  game_score_deleted: "删除游戏成绩",
  home_covers_updated: "更新开幕展",
  approve: "通过",
  reject: "驳回",
  hide: "隐藏",
  restore: "恢复",
  delete: "删除",
  upload: "访客上传",
  login: "登录",
  login_failed: "登录失败",
  login_throttled: "登录限流",
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

// Fixed timezone keeps server-rendered and hydrated markup identical.
const TIME_FORMAT = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function formatTime(ms: number): string {
  return TIME_FORMAT.format(new Date(ms));
}

export function shortHash(hash: string | null): string {
  if (!hash) return "—";
  return hash.slice(0, 10);
}

/** Pending and hidden media must never go through the public /media route. */
export function adminMediaUrl(storageKey: string, file: string): string {
  return `/api/admin/media/${storageKey}/${file}`;
}
