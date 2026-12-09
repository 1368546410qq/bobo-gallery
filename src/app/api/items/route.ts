import type { ItemKind } from "@/lib/db/schema";
import { decodeCursor, listWall, type WallSort } from "@/lib/query";
import { readVisitorId } from "@/lib/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const KINDS: readonly ItemKind[] = ["image", "gif", "video"];
const DEFAULT_LIMIT = 24;
const MAX_LIMIT = 48;

function parseKind(raw: string | null): ItemKind | null {
  return raw !== null && (KINDS as readonly string[]).includes(raw) ? (raw as ItemKind) : null;
}

function parseLimit(raw: string | null): number {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return DEFAULT_LIMIT;
  return Math.min(Math.floor(value), MAX_LIMIT);
}

function parseSort(raw: string | null): WallSort {
  return raw === "likes" ? "likes" : "new";
}

function parseQuery(raw: string | null): string | null {
  const trimmed = raw?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : null;
}

/** Cursor continuation for the wall; the client only ever appends. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  // The appended plates need the same "you liked this" flag as the ones the RSC sent.
  const viewerId = await readVisitorId();
  const page = listWall({
    cursor: decodeCursor(url.searchParams.get("cursor")),
    limit: parseLimit(url.searchParams.get("limit")),
    tag: url.searchParams.get("tag"),
    kind: parseKind(url.searchParams.get("kind")),
    collectionSlug: url.searchParams.get("collection"),
    sort: parseSort(url.searchParams.get("sort")),
    q: parseQuery(url.searchParams.get("q")),
    viewerId,
  });

  return Response.json(page, {
    headers: { "cache-control": "no-store", "content-type": "application/json; charset=utf-8" },
  });
}
