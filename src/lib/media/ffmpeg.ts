import { spawn } from "node:child_process";
import { env } from "../env";

export type RunResult = { code: number; stdout: string; stderr: string };

/** Spawn with an argument array and no shell, so user content can never reach a command line. */
export function run(cmd: string, args: string[], timeoutMs = 60_000): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { windowsHide: true });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.stdout?.on("data", (d: Buffer) => { stdout += d.toString("utf8"); });
    child.stderr?.on("data", (d: Buffer) => { stderr += d.toString("utf8"); });
    child.on("error", (err) => { clearTimeout(timer); reject(err); });
    child.on("close", (code) => { clearTimeout(timer); resolve({ code: code ?? -1, stdout, stderr }); });
  });
}

export const ffmpegPath = () => env.FFMPEG_PATH;
export const ffprobePath = () => env.FFPROBE_PATH;

let ffmpegAvailable: boolean | undefined;

export async function hasFfmpeg(): Promise<boolean> {
  if (ffmpegAvailable !== undefined) return ffmpegAvailable;
  try {
    const res = await run(ffmpegPath(), ["-version"], 10_000);
    ffmpegAvailable = res.code === 0;
  } catch {
    ffmpegAvailable = false;
  }
  return ffmpegAvailable;
}
