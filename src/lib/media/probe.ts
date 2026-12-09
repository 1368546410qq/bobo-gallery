import sharp from "sharp";
import { ffprobePath, run } from "./ffmpeg";

// Windows: libvips caches open file handles, so a later rename/unlink of the same path
// fails with EBUSY. Nothing here needs the handle cache, so switch it off app-wide.
sharp.cache({ files: 0 });

export type Probe = {
  width: number;
  height: number;
  durationMs?: number;
  videoCodec?: string;
  audioCodec?: string;
};

export async function probeImage(file: string): Promise<Probe> {
  const meta = await sharp(file).metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (!width || !height) throw new Error("cannot read image dimensions");
  return { width, height };
}

type FfprobeStream = { codec_type?: string; codec_name?: string; width?: number; height?: number; duration?: string };
type FfprobeOut = { streams?: FfprobeStream[]; format?: { duration?: string } };

export async function probeVideo(file: string): Promise<Probe> {
  const res = await run(
    ffprobePath(),
    ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file],
    30_000,
  );
  if (res.code !== 0) throw new Error(`ffprobe failed: ${res.stderr.slice(0, 200)}`);
  const parsed = JSON.parse(res.stdout) as FfprobeOut;
  const video = parsed.streams?.find((s) => s.codec_type === "video");
  if (!video?.width || !video.height) throw new Error("no video stream found");
  const audio = parsed.streams?.find((s) => s.codec_type === "audio");
  const seconds = Number(video.duration ?? parsed.format?.duration ?? 0);
  return {
    width: video.width,
    height: video.height,
    durationMs: Number.isFinite(seconds) ? Math.round(seconds * 1000) : undefined,
    videoCodec: video.codec_name,
    audioCodec: audio?.codec_name,
  };
}
