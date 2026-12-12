"use client";

import { useMemo } from "react";
import { BackToTop } from "@/components/site/BackToTop";
import { DesktopIndex } from "./DesktopIndex";
import { IndexDrawer } from "./IndexDrawer";
import { groupIndexByMonth } from "./index-model";
import { useWall } from "./wall-context";

export function GalleryIndex() {
  const { coverIds, loadedItems, jumpTo, fullIndex, retryIndex, currentId, selectArrived } = useWall();
  const loaded = useMemo(() => new Set(loadedItems.map(({ id }) => id)), [loadedItems]);
  const groups = useMemo(() => groupIndexByMonth(fullIndex?.items ?? [], coverIds), [fullIndex, coverIds]);

  function choose(itemId: string, issueId?: string) {
    void jumpTo(itemId, issueId ? { issueId } : { onArrive: () => selectArrived(itemId) });
  }

  const status = !fullIndex ? "正在读取索引…" : fullIndex.failed
    ? <button type="button" onClick={retryIndex} className="index-retry">重试索引</button>
    : "暂无作品";

  return (
    <>
      <DesktopIndex
        groups={groups}
        ordered={fullIndex?.items ?? []}
        loaded={loaded}
        currentId={currentId}
        choose={choose}
        status={status}
      />
      <BackToTop><IndexDrawer groups={groups} currentId={currentId} choose={choose} status={status} /></BackToTop>
    </>
  );
}
