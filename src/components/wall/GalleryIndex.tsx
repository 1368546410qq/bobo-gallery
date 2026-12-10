"use client";

import { useContext, useEffect, useMemo, useState } from "react";
import { BackToTop } from "@/components/site/BackToTop";
import type { WallIndexItem } from "@/lib/query";
import { DesktopIndex } from "./DesktopIndex";
import { IndexDrawer } from "./IndexDrawer";
import { groupIndexByMonth } from "./index-model";
import { useCurrentPlate } from "./use-current-plate";
import { WallContext, type WallFilter } from "./Wall";

export function GalleryIndex({ tag, q, sort }: WallFilter) {
  const { featuredId, loadedItems, jumpTo } = useContext(WallContext)!;
  const [result, setResult] = useState<{ items: WallIndexItem[]; failed: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { currentId, selectArrived } = useCurrentPlate(loadedItems);
  const loaded = useMemo(() => new Set(loadedItems.map(({ id }) => id)), [loadedItems]);
  const groups = useMemo(() => groupIndexByMonth(result?.items ?? [], featuredId), [result, featuredId]);
  const retry = () => {
    setResult(null);
    setAttempt((n) => n + 1);
  };

  useEffect(() => {
    const request = new AbortController();
    const params = new URLSearchParams();
    if (tag) params.set("tag", tag);
    if (q) params.set("q", q);
    if (sort) params.set("sort", sort);
    fetch(`/api/items/index?${params}`, { signal: request.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`index request failed: ${response.status}`);
        return response.json() as Promise<{ items: WallIndexItem[] }>;
      })
      .then(({ items }) => {
        if (!request.signal.aborted) setResult({ items, failed: false });
      })
      .catch(() => {
        if (!request.signal.aborted) setResult({ items: [], failed: true });
      });
    return () => request.abort();
  }, [tag, q, sort, attempt]);

  function choose(itemId: string, issueId?: string) {
    void jumpTo(itemId, issueId ? { issueId } : { onArrive: () => selectArrived(itemId) });
  }

  const status = !result ? "正在读取索引…" : result.failed
    ? <button type="button" onClick={retry} className="index-retry">重试索引</button>
    : "暂无作品";

  return (
    <>
      <DesktopIndex
        groups={groups}
        ordered={result?.items ?? []}
        loaded={loaded}
        currentId={currentId}
        choose={choose}
        status={status}
      />
      <BackToTop><IndexDrawer groups={groups} currentId={currentId} choose={choose} status={status} /></BackToTop>
    </>
  );
}
