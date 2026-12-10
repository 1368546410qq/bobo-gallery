import { ITEM_KINDS } from "@/lib/db/schema";
import type { WallFilters } from "@/lib/query";

export function parseWallFilters(params: URLSearchParams): WallFilters {
  const kind = params.get("kind");
  return {
    tag: params.get("tag"),
    q: params.get("q")?.trim() || null,
    sort: params.get("sort") === "likes" ? "likes" : "new",
    collectionSlug: params.get("collection"),
    kind: ITEM_KINDS.find((entry) => entry === kind) ?? null,
  };
}
