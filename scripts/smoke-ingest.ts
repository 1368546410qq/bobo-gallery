import "./_env";
import { promises as fsp } from "node:fs";
import sharp from "sharp";
import { eq } from "drizzle-orm";
import { getDb } from "../src/lib/db/client";
import { assets, items } from "../src/lib/db/schema";
import { ingest } from "../src/lib/media/ingest";
import { storage, tmpFilePath } from "../src/lib/storage";

/**
 * Reproduces the Windows failure mode the importer found: sharp probes a temp JPEG,
 * then ingest renames that same path into the blob store. EBUSY here means the fd cache came back.
 */
async function main() {
  const seed = tmpFilePath() + ".jpg";
  await sharp({ create: { width: 64, height: 48, channels: 3, background: { r: 200, g: 60, b: 40 } } })
    .jpeg({ quality: 80 })
    .toFile(seed);

  const tmpPath = tmpFilePath();
  await fsp.copyFile(seed, tmpPath);
  await fsp.rm(seed, { force: true });

  let itemId = "";
  try {
    const result = await ingest({ tmpPath, originalName: "smoke 图像(1).jpg", status: "pending" });
    itemId = result.itemId;
    console.log(`PASS ingest ok itemId=${result.itemId} deduped=${result.deduped}`);
  } catch (err) {
    console.error("FAIL ingest threw:", err instanceof Error ? `${err.name}: ${err.message}` : err);
    process.exit(1);
  }

  const db = getDb();
  const row = db.select().from(items).where(eq(items.id, itemId)).get();
  if (!row) throw new Error("FAIL item row missing");
  const derived = db.select().from(assets).where(eq(assets.itemId, itemId)).all();
  console.log(`PASS row w=${row.width} h=${row.height} bytes=${row.bytes} assets=${derived.length}`);

  // Clean up so the smoke run leaves the real database and disk untouched.
  db.delete(assets).where(eq(assets.itemId, itemId)).run();
  db.delete(items).where(eq(items.id, itemId)).run();
  await storage.removeItem(row.storageKey, row.ext);
  console.log("PASS cleanup done");
}

main().catch((err) => {
  console.error("FAIL", err instanceof Error ? err.message : err);
  process.exit(1);
});
