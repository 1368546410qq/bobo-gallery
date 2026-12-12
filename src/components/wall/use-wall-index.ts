import { useCallback, useEffect, useState } from "react";
import type { WallIndexItem, WallItem } from "@/lib/query";
import type { WallFilter } from "./wall-context";

export type WallIndexData = { items: WallIndexItem[]; works?: WallItem[]; failed: boolean };

export function useWallIndex(enabled: boolean, { tag, q, sort, collectionSlug }: WallFilter, canvas = false) {
  const [result, setResult] = useState<WallIndexData | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled || (result && (!canvas || result.works || result.failed))) return;
    const request = new AbortController();
    const params = new URLSearchParams();
    if (tag) params.set("tag", tag);
    if (q) params.set("q", q);
    if (sort) params.set("sort", sort);
    if (collectionSlug) params.set("collection", collectionSlug);
    if (canvas) params.set("view", "canvas");
    fetch(`/api/items/index?${params}`, { signal: request.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`index request failed: ${response.status}`);
        return response.json() as Promise<{ items: WallIndexItem[]; works?: WallItem[] }>;
      })
      .then(({ items, works }) => {
        if (!request.signal.aborted) setResult({ items, works, failed: false });
      })
      .catch(() => {
        if (!request.signal.aborted) setResult({ items: [], failed: true });
      });
    return () => request.abort();
  }, [enabled, result, tag, q, sort, collectionSlug, attempt, canvas]);

  const flipIndexLike = useCallback((itemId: string) => {
    setResult(previous => previous?.works ? { ...previous, works: previous.works.map(item => item.id === itemId
      ? { ...item, likedByMe: !item.likedByMe, likeCount: Math.max(0, item.likeCount + (item.likedByMe ? -1 : 1)) }
      : item) } : previous);
  }, []);

  function retryIndex() {
    setResult(null);
    setAttempt((n) => n + 1);
  }

  return { fullIndex: canvas && result && !result.works && !result.failed ? null : result, retryIndex, flipIndexLike };
}
