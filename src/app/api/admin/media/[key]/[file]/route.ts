import { getSession } from "@/lib/auth";
import { PRIVATE_CACHE, serveMedia } from "@/lib/media/serve";

export const runtime = "nodejs";

export async function GET(
  req: Request,
  ctx: { params: Promise<{ key: string; file: string }> },
) {
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });
  const { key, file } = await ctx.params;
  return serveMedia({ key, file, req, cacheControl: PRIVATE_CACHE, scope: "admin" });
}
