"use client";

import { createContext, useContext, type Dispatch, type Ref, type SetStateAction } from "react";
import type { WallItem, WallSort } from "@/lib/query";
import type { WallIndexData } from "./use-wall-index";
import type { JumpOptions, WallMode } from "./modes/types";

export type WallFilter = {
  tag?: string | null;
  q?: string | null;
  sort?: WallSort;
  collectionSlug?: string | null;
};

export type WallState = {
  mode: WallMode;
  isHome: boolean;
  filter?: WallFilter;
  switchMode: (id: string, itemId?: string) => void;
  jumpTo: (itemId: string, options?: JumpOptions) => Promise<boolean>;
  loadedItems: readonly WallItem[];
  coverIds: readonly string[];
  activeCoverId: string | null;
  setActiveCoverId: (id: string) => void;
  currentId: string | null;
  setCurrentId: Dispatch<SetStateAction<string | null>>;
  selectArrived: (id: string) => void;
  fullIndex: WallIndexData | null;
  notifyModeReady: () => void;
  retryIndex: () => void;
  loadMore: () => Promise<boolean>;
  sentinelRef: Ref<HTMLDivElement>;
  exhausted: boolean;
  loading: boolean;
  locating: boolean;
  failed: boolean;
  notice: string | null;
  openIndex: number | null;
  setOpenIndex: (index: number | null) => void;
  closeViewer: () => void;
  startScreening: (itemId?: string) => void;
  toggleLike: (itemId: string) => void;
};

const WallContext = createContext<WallState | null>(null);
export { WallContext };

export function useWall() {
  const wall = useContext(WallContext);
  if (!wall) throw new Error("useWall requires a WallProvider");
  return wall;
}

export function useHomeWallView() {
  const wall = useContext(WallContext);
  return wall?.isHome ? wall.mode.id : undefined;
}
