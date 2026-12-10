import { listWallIndex } from "@/lib/query";
import { parseWallFilters } from "../filters";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  const filters = parseWallFilters(new URL(request.url).searchParams);
  return Response.json({ items: listWallIndex(filters) }, {
    headers: { "cache-control": "no-store" },
  });
}
