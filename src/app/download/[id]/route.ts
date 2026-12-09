import { eq } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { items } from "@/lib/db/schema";
import { PRIVATE_CACHE, serveMedia } from "@/lib/media/serve";

export const runtime = "nodejs";

export async function GET(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const row = getDb().select().from(items).where(eq(items.id, id)).get();
  if (!row || row.deletedAt !== null) return new Response("Not found", { status: 404 });

  const session = await getSession();
  if (!session && row.status !== "approved") return new Response("Not found", { status: 404 });

  return serveMedia({
    key: row.storageKey,
    file: "orig",
    req,
    cacheControl: session ? PRIVATE_CACHE : "public, max-age=86400",
    scope: session ? "admin" : "public",
    forceDownload: row.originalName,
  });
}
