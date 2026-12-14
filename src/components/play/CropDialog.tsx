"use client";

import { useEffect, useRef, useState } from "react";
import { clampCrop, MAX_ZOOM, type Crop } from "@/lib/play/share";
import { playButton } from "./PlayUI";

export function CropDialog({ src, name, initial, onSave, onClose }: {
  src: string; name: string; initial: Crop; onSave: (crop: Crop) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; crop: Crop } | null>(null);
  const [crop, setCrop] = useState(initial);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);

  const side = size ? Math.min(size.w, size.h) / crop.zoom : 1;
  const adjust = (value: Crop) => size ? clampCrop(value, size.w, size.h) : value;
  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="bobo-crop-title"
      className="m-auto max-h-[90dvh] w-[min(24rem,calc(100%_-_2rem))] overflow-auto border border-hair bg-ink-2 p-5 text-bone backdrop:bg-ink/80">
      <h2 id="bobo-crop-title" className="mb-4 font-serif text-xl">裁剪 · {name}</h2>
      <p className="mb-3 text-sm text-bone-dim">拖动图片调整位置，或用下方滑块微调。</p>
      <div className="relative mx-auto aspect-square w-48 max-w-full touch-none cursor-grab overflow-hidden rounded-full border border-hair bg-ink active:cursor-grabbing"
        onPointerDown={(event) => {
          if (!size) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, crop };
        }}
        onPointerMove={(event) => {
          const start = drag.current;
          if (!size || !start || start.id !== event.pointerId) return;
          const diameter = event.currentTarget.clientWidth;
          setCrop(adjust({ ...start.crop,
            x: start.crop.x - (event.clientX - start.x) * side / diameter / size.w,
            y: start.crop.y - (event.clientY - start.y) * side / diameter / size.h,
          }));
        }}
        onLostPointerCapture={() => { drag.current = null; }}>
        <img src={src} alt="" draggable={false}
          onLoad={(event) => {
            const w = event.currentTarget.naturalWidth, h = event.currentTarget.naturalHeight;
            if (w && h) { setSize({ w, h }); setCrop((value) => clampCrop(value, w, h)); }
          }}
          onError={() => setFailed(true)}
          className="pointer-events-none absolute max-w-none select-none"
          style={size ? { width: `${100 * size.w / side}%`, height: `${100 * size.h / side}%`,
            left: `${50 - 100 * crop.x * size.w / side}%`, top: `${50 - 100 * crop.y * size.h / side}%` }
            : { visibility: "hidden" }}
        />
        {failed && <span className="absolute inset-0 grid place-items-center text-sm text-bone-dim">静帧无法加载</span>}
      </div>
      <div className="my-4 space-y-2 text-sm">
        <label className="grid grid-cols-[5rem_1fr] gap-2">缩放
          <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={crop.zoom} disabled={!size}
            onChange={(event) => setCrop(adjust({ ...crop, zoom: Number(event.target.value) }))} />
        </label>
        {(["x", "y"] as const).map((axis) => {
          const half = size ? side / 2 / (axis === "x" ? size.w : size.h) : 0.5;
          return (
            <label key={axis} className="grid grid-cols-[5rem_1fr] gap-2">{axis === "x" ? "水平中心" : "垂直中心"}
              <input type="range" min={half} max={1 - half} step={0.001} value={crop[axis]} disabled={!size || half >= 0.5}
                onChange={(event) => setCrop(adjust({ ...crop, [axis]: Number(event.target.value) }))} />
            </label>
          );
        })}
      </div>
      <div className="flex justify-end gap-2">
        <button className={playButton} onClick={() => dialog.current?.close()}>取消</button>
        <button className={playButton} disabled={!size || failed} onClick={() => onSave(crop)}>应用裁剪</button>
      </div>
    </dialog>
  );
}
