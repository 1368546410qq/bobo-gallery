import { DEFAULT_WALL_VIEW } from "./modes/view";
import type { CSSProperties } from "react";
import type { ItemKind } from "@/lib/db/schema";

/** Track count per cqw of container width: grid-auto-rows is calc(100cqw / 600). */
const TRACKS_PER_CQW = 6;
/** Column gap and the plate's own bottom gutter, both in cqw (see globals.css). */
const GAP_CQW = 2;
/** Plates taller than this are cropped by the wall, not by the image itself. */
const MAX_ASPECT = 2.6;
/** Column counts of the wall grid, in the order the CSS breakpoints apply them. */
export const WALL_COLUMN_COUNTS = [2, 3, 4] as const;

/**
 * Track count for one plate. Because both the track and the gutter are expressed in
 * cqw, this depends only on the aspect ratio and the column count — never on the
 * measured viewport, so server markup and client hydration agree exactly.
 */
export function plateSpanWidth(width: number, height: number, columns: number): number {
  const safeWidth = width > 0 ? width : 1;
  const aspect = Math.min(Math.max(height / safeWidth, 0.2), MAX_ASPECT);
  const columnCqw = (100 - (columns - 1) * GAP_CQW) / columns;
  return Math.ceil((aspect * columnCqw + GAP_CQW) * TRACKS_PER_CQW) + 1;
}

export function plateSpanStyle(width: number, height: number): CSSProperties {
  const vars: Record<string, number> = {
    "--sp2": plateSpanWidth(width, height, WALL_COLUMN_COUNTS[0]),
    "--sp3": plateSpanWidth(width, height, WALL_COLUMN_COUNTS[1]),
    "--sp4": plateSpanWidth(width, height, WALL_COLUMN_COUNTS[2]),
  };
  return vars as unknown as CSSProperties;
}

/** Accession number: the plate's rank in the wall, newest first. */
export function specimenNo(index: number): string {
  return `№ ${String(Math.max(index, 0)).padStart(4, "0")}`;
}

export function formatDims(width: number, height: number): string {
  return `${width}×${height}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1000) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1000) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(1)} GB`;
}

export function formatDuration(durationMs: number | null): string | null {
  if (durationMs === null || !Number.isFinite(durationMs) || durationMs <= 0) return null;
  const seconds = durationMs / 1000;
  return seconds < 10 ? `${seconds.toFixed(1)}s` : `${Math.round(seconds)}s`;
}

/** One-line specimen label: number · dimensions · volume. */
export function specimenLabel(input: { width: number; height: number; bytes: number }, index: number): string {
  return `${specimenNo(index)} · ${formatDims(input.width, input.height)} · ${formatBytes(input.bytes)}`;
}

/** Short marker for animated plates, which would otherwise read as stills. */
export function kindChip(kind: ItemKind): string | null {
  if (kind === "gif") return "gif";
  if (kind === "video") return "mp4";
  return null;
}

export function kindName(kind: ItemKind): string {
  if (kind === "gif") return "动图";
  if (kind === "video") return "影片";
  return "图片";
}

/** Archive dates are printed in Beijing time so the server output is deterministic. */
export function formatDate(timestamp: number): string {
  return new Date(timestamp + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

/** The filters and display mode the public wall keeps in the query string. */
export type WallParams = { q?: string | null; tag?: string | null; sort?: "new" | "likes"; view?: string | null };

/**
 * Every wall control is a link, so the view state has to survive the round trip:
 * search, tag, sort and display mode are carried forward together, defaults omitted.
 */
export function wallHref(params: WallParams): string {
  const search = new URLSearchParams();
  const q = params.q?.trim();
  if (q) search.set("q", q);
  if (params.tag) search.set("tag", params.tag);
  if (params.sort === "likes") search.set("sort", "likes");
  if (params.view && params.view !== DEFAULT_WALL_VIEW) search.set("view", params.view);
  const query = search.toString();
  return query ? `/?${query}` : "/";
}
