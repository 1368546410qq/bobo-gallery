import "./_env";
import { mkdirSync } from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";

// Windows 10+ 自带 bsdtar，不需要额外依赖就能把整个 data 目录打成 tar.gz。
function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

async function main() {
  const dataDir = path.resolve(process.env.DATA_DIR ?? "./data");
  const outDir = path.resolve("./backups");
  mkdirSync(outDir, { recursive: true });
  const target = path.join(outDir, `bobo-${stamp()}.tar.gz`);
  await new Promise<void>((resolve, reject) => {
    const child = spawn("tar", ["-czf", target, "-C", path.dirname(dataDir), path.basename(dataDir)], {
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`tar exited ${code}`))));
  });
  console.log(`备份完成: ${target}`);
}

main().catch((err) => {
  console.error("备份失败:", err instanceof Error ? err.message : err);
  process.exit(1);
});
