"use client";

import { useEffect, useState } from "react";

/** Cache by image URL: a colour never needs computing twice for the same plate. */
const cache = new Map<string, string | null>();

function hex(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
}

/**
 * Averages a 32x32 downscale, weighting saturated pixels so a mostly-dark frame
 * still yields a usable wall tint instead of near-black mush.
 */
function sample(img: HTMLImageElement): string | null {
  const size = 32;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  try {
    ctx.drawImage(img, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);
    let r = 0, g = 0, b = 0, weight = 0;
    for (let i = 0; i < data.length; i += 4) {
      const pr = data[i]!, pg = data[i + 1]!, pb = data[i + 2]!;
      const max = Math.max(pr, pg, pb);
      const min = Math.min(pr, pg, pb);
      const saturation = max === 0 ? 0 : (max - min) / max;
      const w = 0.15 + saturation * 1.85;
      r += pr * w;
      g += pg * w;
      b += pb * w;
      weight += w;
    }
    if (weight === 0) return null;
    return `#${hex(r / weight)}${hex(g / weight)}${hex(b / weight)}`;
  } catch {
    return null;
  }
}

export function useDominantColor(src: string | null): string | null {
  const [color, setColor] = useState<string | null>(src ? (cache.get(src) ?? null) : null);
  useEffect(() => {
    if (!src) { setColor(null); return; }
    const cached = cache.get(src);
    if (cached !== undefined) { setColor(cached); return; }
    let cancelled = false;
    const img = new Image();
    img.decoding = "async";
    img.src = src;
    const done = () => {
      if (cancelled) return;
      const value = sample(img);
      cache.set(src, value);
      setColor(value);
    };
    if (img.complete) done();
    else {
      img.addEventListener("load", done, { once: true });
      img.addEventListener("error", () => { if (!cancelled) setColor(null); }, { once: true });
    }
    return () => { cancelled = true; };
  }, [src]);
  return color;
}
