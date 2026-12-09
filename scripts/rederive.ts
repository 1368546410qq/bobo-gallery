import "./_env";
import { promises as fsp } from "node:fs";
import { eq, inArray } from "drizzle-orm";
import { getDb } from "../src/lib/db/client";
import { assets, items } from "../src/lib/db/schema";
import { newAssetId } from "../src/lib/ids";
import { deriveAssets } from "../src/lib/media/derive";
import { storage } from "../src/lib/storage";

/**
 * Rebuilds derivatives for every gif/video whose expected roles are missing.
 * Idempotent: run it after any change to the derive pipeline.
 * Usage: pnpm tsx scripts/rederive.ts [role=loop]
 */
const wantedRole = process.argv[2] ?? "loop";

async function main() {
  const db = getDb();
  const media = db.select().from(items).where(inArray(items.kind, ["gif", "video"])).all();
  let touched = 0;

  for (const item of media) {
    const rows = db.select().from(assets).where(eq(assets.itemId, item.id)).all();
    if (rows.some((r) => r.role === wantedRole)) continue;

    await fsp.rm(storage.derivedDir(item.storageKey), { recursive: true, force: true });
    db.delete(assets).where(eq(assets.itemId, item.id)).run();

    const derived = await deriveAssets({
      srcPath: storage.originalPath(item.storageKey, item.ext),
      key: item.storageKey,
      kind: item.kind,
    });
    if (derived.assets.length > 0) {
      db.insert(assets)
        .values(
          derived.assets.map((a) => ({
            id: newAssetId(),
            itemId: item.id,
            role: a.role,
            key: a.name,
            width: a.width,
            height: a.height,
            bytes: a.bytes,
            format: a.format,
          })),
        )
        .run();
    }
    touched += 1;
    console.log(`rebuilt ${item.originalName} ${item.width}x${item.height} roles=${derived.assets.map((a) => a.role).join(",")}`);
  }

  console.log(`rederive complete: touched=${touched}`);
}

main().catch((err) => {
  console.error("rederive failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
