import { DEFAULT_WALL_VIEW } from "./view";
import { IssuesMode } from "./IssuesMode";
import { ReaderMode } from "./ReaderMode";
import { GridWall } from "./GridWall";
import { HallMode } from "./HallMode";
import { jumpToHall } from "./hall-navigation";
import { jumpToCanvas } from "./canvas-navigation";
import { lazy, Suspense } from "react";
import type { Destination, WallMode } from "./types";
import { plateId, revealPlate } from "../plate-anchor";

function IssuesIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" aria-hidden="true">
      <rect x="1.5" y="2.5" width="13" height="4" />
      <rect x="1.5" y="9.5" width="5" height="4" />
      <rect x="9.5" y="9.5" width="5" height="4" />
    </svg>
  );
}

function ReaderIcon() {
  return <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" aria-hidden="true">
    <path d="M8 4C6.5 2.8 4 2.5 1.5 3v9.5C4 12 6.5 12.3 8 13.5c1.5-1.2 4-1.5 6.5-1V3C12 2.5 9.5 2.8 8 4Zm0 0v9.5" />
  </svg>;
}

function jumpToAnchor({ itemId, issueId, onArrive, instant }: Destination) {
  const anchor = issueId ?? plateId(itemId);
  const element = document.getElementById(anchor);
  if (!element) return;
  return { anchor, cleanup: revealPlate(element, onArrive, Boolean(issueId || instant), instant) };
}

const issues: WallMode = {
  id: DEFAULT_WALL_VIEW,
  name: "期展",
  Icon: IssuesIcon,
  Render: IssuesMode,
  usesInfiniteScroll: true,
  usesSideIndex: true,
  needsFullIndex: true,
  observesPlateAnchors: true,
  jumpTo: jumpToAnchor,
};

const reader: WallMode = {
  id: "reader",
  name: "阅览",
  Icon: ReaderIcon,
  Render: ReaderMode,
  usesInfiniteScroll: true,
  observesOwnEnd: true,
  usesSideIndex: true,
  needsFullIndex: true,
  jumpTo: jumpToAnchor,
};

const hall: WallMode = {
  id: "hall",
  name: "展厅",
  Icon: () => <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" aria-hidden="true">
    <path d="M1 3.5h14v9H1zM5 3.5v9M11 3.5v9M6.5 8h3m-1.5-1.5L9.5 8 8 9.5" />
  </svg>,
  Render: HallMode,
  usesInfiniteScroll: true,
  observesOwnEnd: true,
  usesSideIndex: true,
  needsFullIndex: true,
  jumpTo: jumpToHall,
};

const LazyCanvas = lazy(() => import("./CanvasMode"));
const canvas: WallMode = {
  id: "canvas",
  name: "漫游",
  Icon: () => <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" aria-hidden="true">
    <path d="M1 1.5h5v4H1zM10 2.5h5v6h-5zM3 10.5h6v4H3zM12 12h3" />
  </svg>,
  Render: () => <Suspense fallback={<p role="status">正在展开画布…</p>}><LazyCanvas /></Suspense>,
  usesInfiniteScroll: false,
  usesSideIndex: false,
  needsFullIndex: true,
  jumpTo: jumpToCanvas,
};

export const wallModes: readonly WallMode[] = [issues, reader, hall, canvas];
export const wallModeIds = wallModes.map(({ id }) => id);
export const defaultMode = issues;

// Collection layout is deliberately outside the home mode picker.
export const gridMode: WallMode = {
  id: "grid",
  name: "合集",
  Icon: IssuesIcon,
  Render: GridWall,
  usesInfiniteScroll: true,
  usesSideIndex: false,
  needsFullIndex: false,
  jumpTo: jumpToAnchor,
};
