import { listReaderMetadata } from "@/lib/query";

export const runtime = "nodejs";

export function GET(request: Request) {
  const ids = [...new Set(new URL(request.url).searchParams.getAll("id"))];
  if (ids.length > 5 || ids.some((id) => !id || id.length > 128)) {
    return Response.json({ error: "Invalid item IDs" }, { status: 400 });
  }
  return Response.json({ items: listReaderMetadata(ids) }, { headers: { "cache-control": "no-store" } });
}
