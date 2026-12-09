import { promises as fsp } from "node:fs";
import { eq } from "drizzle-orm";
import { getDb } from "../db/client";
import { assets as assetsTable, items, type ItemStatus } from "../db/schema";
import { newAssetId, newItemId } from "../ids";
import { sha256File, storage } from "../storage";
import { deriveAssets } from "./derive";
import { probeImage, probeVideo } from "./probe";
import { sniff } from "./sniff";

export class IngestError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "IngestError";
  }
}

export type IngestInput = {
  tmpPath: string;
  originalName: string;
  status: Extract<ItemStatus, "pending" | "approved">;
  /** Display title chosen by whoever uploaded it; falls back to the file name. */
  title?: string | null;
  uploaderName?: string | null;
  uploaderVisitorId?: string | null;
  uploaderIpHash?: string | null;
  approvedBy?: string | null;
  createdAt?: number;
};

export type IngestResult = { itemId: string; deduped: boolean; status: ItemStatus };

export async function ingest(input: IngestInput): Promise<IngestResult> {
  const db = getDb();
  try {
    const type = await sniff(input.tmpPath);
    const key = await sha256File(input.tmpPath);

    const existing = db.select().from(items).where(eq(items.storageKey, key)).get();
    if (existing && (existing.status === "approved" || existing.status === "pending" || existing.status === "hidden")) {
      await fsp.rm(input.tmpPath, { force: true });
      return { itemId: existing.id, deduped: true, status: existing.status };
    }

    const probe =
      type.kind === "video" ? await probeVideo(input.tmpPath) : await probeImage(input.tmpPath);
    const now = input.createdAt ?? Date.now();

    await storage.commitOriginal(input.tmpPath, key, type.ext);
    const derived = await deriveAssets({ srcPath: storage.originalPath(key, type.ext), key, kind: type.kind });

    const itemId = existing?.id ?? newItemId();
    const totalBytes = (await fsp.stat(storage.originalPath(key, type.ext))).size;

    db.transaction((tx) => {
      if (existing) {
        tx.update(items)
          .set({
            status: input.status,
            rejectedReason: null,
            failReason: null,
            deletedAt: null,
            uploaderName: input.uploaderName ?? existing.uploaderName,
            createdAt: now,
          })
          .where(eq(items.id, existing.id))
          .run();
        tx.delete(assetsTable).where(eq(assetsTable.itemId, existing.id)).run();
      } else {
        tx.insert(items)
          .values({
            id: itemId,
            storageKey: key,
            ext: type.ext,
            mime: type.mime,
            kind: type.kind,
            bytes: totalBytes,
            width: probe.width,
            height: probe.height,
            durationMs: probe.durationMs ?? null,
            blurDataUrl: derived.blurDataUrl || null,
            status: input.status,
            originalName: input.originalName,
            title: input.title ?? null,
            uploaderName: input.uploaderName ?? null,
            uploaderVisitorId: input.uploaderVisitorId ?? null,
            uploaderIpHash: input.uploaderIpHash ?? null,
            createdAt: now,
            approvedAt: input.status === "approved" ? now : null,
            approvedBy: input.status === "approved" ? (input.approvedBy ?? null) : null,
          })
          .run();
      }

      if (derived.assets.length > 0) {
        tx.insert(assetsTable)
          .values(
            derived.assets.map((a) => ({
              id: newAssetId(),
              itemId,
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
    });

    return { itemId, deduped: Boolean(existing), status: input.status };
  } catch (err) {
    await fsp.rm(input.tmpPath, { force: true });
    if (err instanceof IngestError) throw err;
    const message = err instanceof Error ? err.message : String(err);
    throw new IngestError("ingest_failed", message);
  }
}
