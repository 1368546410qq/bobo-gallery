import { readVisitorId } from "@/lib/visitor";
import { getItemDetail, listComments } from "@/lib/query";

export const runtime = "nodejs";

/**
 * Everything the focus panel needs for one plate, fetched on demand.
 * Keeping this out of the wall payload is what holds the first byte at ~11KB gzipped.
 */
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  let viewerId: string | null = null;
  try {
    viewerId = await readVisitorId();
  } catch {
    viewerId = null;
  }
  const item = getItemDetail(id, viewerId);
  if (!item) return Response.json({ ok: false }, { status: 404 });
  return Response.json(
    {
      ok: true,
      id: item.id,
      title: item.title,
      originalName: item.originalName,
      tags: item.tagList,
      likeCount: item.likeCount,
      likedByMe: item.likedByMe,
      commentCount: item.commentCount,
      comments: listComments(item.id).slice(0, 6),
    },
    { headers: { "cache-control": "private, max-age=15" } },
  );
}
