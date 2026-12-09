import "./_env";
import { promises as fsp } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { eq, or } from "drizzle-orm";
import { getDb, type Db } from "../src/lib/db/client";
import { itemTags, items, tags, type ItemStatus } from "../src/lib/db/schema";
import { newTagId } from "../src/lib/ids";
import { ingest } from "../src/lib/media/ingest";
import sharp from "sharp";
import { sha256File, tmpFilePath } from "../src/lib/storage";

// libvips keeps source descriptors open in its file cache, so the rename/unlink of an ingest
// tmp path fails with EBUSY on Windows. This loop is sequential; the fd cache buys nothing.
sharp.cache({ files: 0 });

const TAG_SLUG = "yuandang";
const TAG_NAME = "原档";
const UPLOADER_NAME = "原档";
const SKIP_STATUSES: readonly ItemStatus[] = ["approved", "pending", "hidden"];
const PROGRESS_EVERY = 10;

/** Trailing copy marker such as " (1)" or "(2)" written by Explorer copy/paste. */
const COPY_SUFFIX = /\s*\(\d+\)$/;
const TIMESTAMP_STEM = /^\d{13}$/;

export type Options = { sourceDir: string; dryRun: boolean };

export function parseArgs(argv: readonly string[]): Options {
  let sourceDir: string | undefined;
  let dryRun = false;
  for (const arg of argv) {
    if (arg === "--dry-run") {
      dryRun = true;
      continue;
    }
    if (arg.startsWith("--")) throw new Error(`unknown flag: ${arg}`);
    if (sourceDir !== undefined) throw new Error("only one source directory is accepted");
    sourceDir = arg;
  }
  if (sourceDir === undefined) throw new Error("usage: pnpm tsx scripts/import.ts <source-dir> [--dry-run]");
  return { sourceDir, dryRun };
}

/** Epoch ms when the file name stem is a 13-digit timestamp, otherwise undefined. */
export function parseTimestampStem(fileName: string): number | undefined {
  const stem = fileName.replace(/\.[^.]*$/, "").replace(COPY_SUFFIX, "");
  return TIMESTAMP_STEM.test(stem) ? Number(stem) : undefined;
}

export function deriveCreatedAt(fileName: string, mtimeMs: number): number {
  return parseTimestampStem(fileName) ?? Math.floor(mtimeMs);
}

async function listSourceFiles(sourceDir: string): Promise<string[]> {
  const dir = path.resolve(sourceDir);
  const entries = await fsp.readdir(dir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
    .map((entry) => path.join(dir, entry.name))
    .sort((a, b) => a.localeCompare(b));
}

function ensureYuandangTag(): string {
  const db = getDb();
  const find = () =>
    db
      .select()
      .from(tags)
      .where(or(eq(tags.slug, TAG_SLUG), eq(tags.name, TAG_NAME)))
      .get();
  const existing = find();
  if (existing) return existing.id;
  const id = newTagId();
  db.insert(tags).values({ id, name: TAG_NAME, slug: TAG_SLUG }).onConflictDoNothing().run();
  return find()?.id ?? id;
}

type FilePlan = { file: string; name: string; createdAt: number; skip: boolean };

async function planFile(db: Db, file: string): Promise<FilePlan> {
  const name = path.basename(file);
  const stat = await fsp.stat(file);
  const key = await sha256File(file);
  const existing = db
    .select({ id: items.id, status: items.status })
    .from(items)
    .where(eq(items.storageKey, key))
    .get();
  const skip = existing !== undefined && SKIP_STATUSES.includes(existing.status);
  return { file, name, createdAt: deriveCreatedAt(name, stat.mtimeMs), skip };
}

async function applyPlan(db: Db, plan: FilePlan, tagId: string | undefined): Promise<"imported" | "skipped"> {
  const tmpPath = tmpFilePath();
  await fsp.copyFile(plan.file, tmpPath);
  const result = await ingest({
    tmpPath,
    originalName: plan.name,
    status: "approved",
    uploaderName: UPLOADER_NAME,
    createdAt: plan.createdAt,
  });
  if (tagId !== undefined) {
    db.insert(itemTags).values({ itemId: result.itemId, tagId }).onConflictDoNothing().run();
  }
  return result.deduped ? "skipped" : "imported";
}

async function main(argv: readonly string[]): Promise<number> {
  const { sourceDir, dryRun } = parseArgs(argv);
  const db = getDb();
  const files = await listSourceFiles(sourceDir);
  const tagId = dryRun ? undefined : ensureYuandangTag();
  console.log(`${dryRun ? "[dry-run] " : ""}source: ${path.resolve(sourceDir)}`);
  console.log(`${dryRun ? "[dry-run] " : ""}files to process: ${files.length}`);

  let imported = 0;
  let skipped = 0;
  const failures: { file: string; message: string }[] = [];

  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    const label = path.basename(file);
    try {
      const plan = await planFile(db, file);
      if (dryRun) {
        console.log(`${plan.skip ? "skip" : "import"} ${plan.name} createdAt=${plan.createdAt}`);
      }
      if (plan.skip) {
        skipped += 1;
      } else if (dryRun) {
        imported += 1;
      } else if ((await applyPlan(db, plan, tagId)) === "imported") {
        imported += 1;
      } else {
        skipped += 1;
      }
    } catch (err) {
      failures.push({ file: label, message: err instanceof Error ? err.message : String(err) });
    }
    const done = i + 1;
    if (done % PROGRESS_EVERY === 0 || done === files.length) {
      console.log(`[${done}/${files.length}] imported=${imported} skipped=${skipped} failed=${failures.length}`);
    }
  }

  if (failures.length > 0) {
    console.log("failures:");
    for (const failure of failures) console.log(`  ${failure.file}: ${failure.message}`);
  }
  console.log(`imported=${imported} skipped=${skipped} failed=${failures.length}`);
  console.log(dryRun ? "dry run complete: nothing written" : "import complete");
  return failures.length > 0 ? 1 : 0;
}

function isEntryPoint(): boolean {
  const script = process.argv[1];
  if (script === undefined) return false;
  const normalize = (p: string) => (process.platform === "win32" ? p.toLowerCase() : p);
  return normalize(path.resolve(script)) === normalize(fileURLToPath(import.meta.url));
}

if (isEntryPoint()) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      console.error("import failed:", err instanceof Error ? err.message : err);
      process.exitCode = 1;
    });
}
