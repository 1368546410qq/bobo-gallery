import { clampCrop, type Selection } from "@/lib/play/share";
import type { PickerItem } from "@/lib/query";

export type GameAsset = { id: string; bitmap: ImageBitmap; color: string; fallback: boolean };
type LoadOptions = { circular: boolean; pixels: number; signal: AbortSignal; onProgress: (ready: number) => void };

export function releaseAssets(assets: GameAsset[]) {
  for (const asset of assets) asset.bitmap.close();
}

async function loadOne(selection: Selection, item: PickerItem | undefined, index: number, options: LoadOptions): Promise<GameAsset> {
  const { signal, circular } = options;
  const pixels = Math.min(1024, Math.max(24, Math.round(options.pixels * Math.min(devicePixelRatio || 1, 3))));
  const surface = document.createElement("canvas");
  surface.width = surface.height = pixels;
  const ctx = surface.getContext("2d");
  if (!ctx) throw new Error("2D 画布不可用");
  const radius = pixels / 2;
  if (circular) {
    ctx.beginPath();
    ctx.arc(radius, radius, radius, 0, 2 * Math.PI);
    ctx.clip();
  }

  let fallback = false;
  let color = "#77716b";
  let source: ImageBitmap | undefined;
  try {
    if (!item?.still) throw new Error("暂无静帧");
    const response = await fetch(item.still, { signal });
    if (!response.ok) throw new Error("静帧无法读取");
    source = await createImageBitmap(await response.blob());
    signal.throwIfAborted();
    if (circular) {
      const { x, y, zoom } = clampCrop(selection.crop, source.width, source.height);
      const side = Math.min(source.width, source.height) / zoom;
      ctx.drawImage(source, x * source.width - side / 2, y * source.height - side / 2, side, side, 0, 0, pixels, pixels);
    } else {
      const ratio = pixels / Math.max(source.width, source.height);
      const w = source.width * ratio, h = source.height * ratio;
      ctx.drawImage(source, (pixels - w) / 2, (pixels - h) / 2, w, h);
    }
    const sample = document.createElement("canvas");
    sample.width = sample.height = 12;
    const sampleCtx = sample.getContext("2d");
    if (sampleCtx) {
      sampleCtx.drawImage(surface, 0, 0, 12, 12);
      const { data } = sampleCtx.getImageData(0, 0, 12, 12);
      let r = 0, g = 0, b = 0, weight = 0;
      for (let i = 0; i < data.length; i += 4) {
        const alpha = data[i + 3] / 255;
        weight += alpha;
        r += data[i] * alpha;
        g += data[i + 1] * alpha;
        b += data[i + 2] * alpha;
      }
      if (weight > 0) color = `rgb(${Math.round(r / weight)} ${Math.round(g / weight)} ${Math.round(b / weight)})`;
    }
  } catch {
    signal.throwIfAborted();
    fallback = true;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, pixels, pixels);
    ctx.fillStyle = "#f2ede4";
    ctx.font = `${pixels * 0.22}px monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`№${index + 1}`, radius, radius);
  } finally {
    source?.close();
  }
  return { id: selection.id, bitmap: await createImageBitmap(surface), color, fallback };
}

/** Two workers bound concurrent decode cost; the caller owns and releases the bitmaps. */
export async function loadAssets(set: Selection[], items: PickerItem[], options: LoadOptions): Promise<GameAsset[]> {
  const byId = new Map(items.map((item) => [item.id, item]));
  const result: GameAsset[] = [];
  let next = 0, finished = 0;
  const worker = async () => {
    for (let i = next++; i < set.length; i = next++) {
      options.signal.throwIfAborted();
      result[i] = await loadOne(set[i], byId.get(set[i].id), i, options);
      if (!options.signal.aborted) options.onProgress(++finished);
    }
  };
  const workers = await Promise.allSettled([worker(), worker()]);
  const failure = workers.find((outcome) => outcome.status === "rejected");
  if (failure || options.signal.aborted) {
    releaseAssets(result.filter(Boolean));
    throw failure?.reason ?? options.signal.reason;
  }
  return result;
}
