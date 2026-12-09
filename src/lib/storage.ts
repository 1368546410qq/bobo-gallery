import { createHash, randomBytes } from "node:crypto";
import { createReadStream, mkdirSync, promises as fsp } from "node:fs";
import path from "node:path";
import { blobsDir, derivedDir, tmpDir } from "./env";

export function tmpFilePath(): string {
  return path.join(tmpDir, randomBytes(12).toString("hex"));
}

export async function sha256File(file: string): Promise<string> {
  const hash = createHash("sha256");
  await new Promise<void>((resolve, reject) => {
    createReadStream(file)
      .on("data", (chunk) => hash.update(chunk))
      .on("error", reject)
      .on("end", () => resolve());
  });
  return hash.digest("hex");
}

/** Local content-addressed store. Swap this implementation to move to S3/R2. */
export interface StorageDriver {
  originalPath(key: string, ext: string): string;
  derivedDir(key: string): string;
  derivedPath(key: string, name: string): string;
  commitOriginal(tmpPath: string, key: string, ext: string): Promise<void>;
  removeItem(key: string, ext: string): Promise<void>;
}

class LocalFsStorage implements StorageDriver {
  originalPath(key: string, ext: string): string {
    return path.join(blobsDir, key.slice(0, 2), `${key}.${ext}`);
  }

  derivedDir(key: string): string {
    return path.join(derivedDir, key.slice(0, 2), key);
  }

  derivedPath(key: string, name: string): string {
    return path.join(this.derivedDir(key), name);
  }

  async commitOriginal(tmpPath: string, key: string, ext: string): Promise<void> {
    const dest = this.originalPath(key, ext);
    mkdirSync(path.dirname(dest), { recursive: true });
    await fsp.rename(tmpPath, dest);
  }

  async removeItem(key: string, ext: string): Promise<void> {
    await fsp.rm(this.originalPath(key, ext), { force: true });
    await fsp.rm(this.derivedDir(key), { recursive: true, force: true });
  }
}

export const storage: StorageDriver = new LocalFsStorage();
