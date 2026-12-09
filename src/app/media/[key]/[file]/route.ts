import { IMMUTABLE_CACHE, serveMedia } from "@/lib/media/serve";

export const runtime = "nodejs";

export async function GET(
  req: Request,
  ctx: { params: Promise<{ key: string; file: string }> },
) {
  const { key, file } = await ctx.params;
  return serveMedia({ key, file, req, cacheControl: IMMUTABLE_CACHE, scope: "public" });
}
