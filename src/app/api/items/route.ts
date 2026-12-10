import { decodeCursor, listWall } from "@/lib/query";
import { readVisitorId } from "@/lib/visitor";
import { WALL_PAGE_SIZE } from "@/lib/wall-order";
import { parseWallFilters } from "./filters";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_LIMIT = 48;

function parseLimit(raw: string | null): number {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return WALL_PAGE_SIZE;
  return Math.min(Math.floor(value), MAX_LIMIT);
}

/** Cursor continuation for the wall; the client only ever appends. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  // The appended plates need the same "you liked this" flag as the ones the RSC sent.
  const viewerId = await readVisitorId();
  const page = listWall({
    cursor: decodeCursor(url.searchParams.get("cursor")),
    limit: parseLimit(url.searchParams.get("limit")),
    ...parseWallFilters(url.searchParams),
    viewerId,
  });

  return Response.json(page, {
    headers: { "cache-control": "no-store", "content-type": "application/json; charset=utf-8" },
  });
}
