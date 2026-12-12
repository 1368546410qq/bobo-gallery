import { useEffect, useState } from "react";
import type { ReaderMetadata } from "@/lib/query";

export function useReaderMetadata(ids: string[]) {
  const [cache, setCache] = useState<Map<string, ReaderMetadata | null>>(() => new Map());
  const query = new URLSearchParams(ids.filter((id) => !cache.has(id)).map((id) => ["id", id])).toString();
  useEffect(() => {
    if (!query) return;
    const request = new AbortController();
    fetch(`/api/items/reader?${query}`, { signal: request.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Could not load reader metadata");
        return response.json() as Promise<{ items: ReaderMetadata[] }>;
      })
      .then(({ items }) => {
        if (request.signal.aborted) return;
        const missing = new URLSearchParams(query).getAll("id");
        setCache((previous) => {
          const next = new Map(previous);
          for (const id of missing) next.set(id, null);
          for (const item of items) next.set(item.id, item);
          return next;
        });
      })
      .catch(() => { /* The work remains readable with the metadata from the wall page. */ });
    return () => request.abort();
  }, [query]);
  return cache;
}
