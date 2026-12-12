import { listCanvasItems, listPickerItems, listWallIndex } from "@/lib/query";
import { readVisitorId } from "@/lib/visitor";
import { parseWallFilters } from "../filters";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const filters = parseWallFilters(params);
  if (params.get("view") === "picker") {
    return Response.json({ items: listPickerItems(filters) }, { headers: { "cache-control": "no-store" } });
  }
  if (params.get("view") === "screening") {
    const items = listWallIndex(filters);
    const works = listCanvasItems(filters).map(({ id, preview, loop, durationMs, blurDataUrl }) => ({ id, preview, loop, durationMs, blurDataUrl }));
    return Response.json({ items, works }, { headers: { "cache-control": "no-store" } });
  }
  const works = params.get("view") === "canvas" ? listCanvasItems(filters, await readVisitorId()) : undefined;
  return Response.json({ items: listWallIndex(filters), ...(works ? { works } : {}) }, {
    headers: { "cache-control": "no-store" },
  });
}
