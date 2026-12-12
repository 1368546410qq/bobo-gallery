"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { WallItem } from "@/lib/query";
import { specimenNo } from "../format";
import { plateId } from "../plate-anchor";
import { usePlatePlayback } from "../use-plate-playback";
import { useWall } from "../wall-context";
import { canvasLayout, canvasVisible, type CanvasPose, type CanvasSize, type CanvasWork } from "./canvas-layout";
import { registerCanvasNavigation } from "./canvas-navigation";
import { useCanvasCamera } from "./use-canvas-camera";
import { ArtworkImage } from "../ArtworkImage";

function CanvasWorkMedia({ item, box, busy, scale, active, touchDevice, onKeyboardOpen }: {
  item: WallItem; box: CanvasWork; busy: boolean; scale: number; active: boolean; touchDevice: boolean; onKeyboardOpen: () => void;
}) {
  const { toggleLike, openIndex } = useWall();
  const [hovered, setHovered] = useState(false);
  const desired = scale >= .85 ? item.preview ?? item.thumb : item.thumb;
  const [image, setImage] = useState<string | null>(null);
  useEffect(() => {
    if (!busy && scale >= .45) setImage(desired);
  }, [busy, desired, scale]);
  const playing = !busy && openIndex === null && (hovered || (active && touchDevice)) && scale >= .45;
  const { videoRef, centerRef, setMouseInside } = usePlatePlayback(item.loop, playing, active && touchDevice);
  const title = item.title ?? item.originalName;
  return <article id={plateId(item.id)} data-canvas-item={item.id} data-current={active} className="canvas-work"
    style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
    onPointerEnter={event => { if (event.pointerType === "mouse") { setHovered(true); setMouseInside(true); } }}
    onPointerLeave={() => { setHovered(false); setMouseInside(false); }}>
    <button type="button" className="canvas-image" aria-label={`${specimenNo(box.index + 1)}，${title}，双击居中，居中后点击打开灯箱`}
      onClick={event => { if (event.detail === 0) onKeyboardOpen(); }}>
      {item.blurDataUrl ? <img data-item-media={!image || scale < .45 ? item.id : undefined} className="canvas-blur" src={item.blurDataUrl} alt="" draggable={false} /> : null}
      {image && scale >= .45 ? <ArtworkImage blurDataUrl={item.blurDataUrl} data-item-media={item.id} src={image} alt="" width={item.width} height={item.height} draggable={false} decoding="async" /> : null}
      {playing && item.loop ? <>
        <span ref={centerRef} className="plate-center" aria-hidden />
        <video ref={videoRef} data-item-media={item.id} src={item.loop} poster={image ?? item.thumb} muted playsInline loop preload="none" aria-hidden />
      </> : null}
      <span className="canvas-work-label">{specimenNo(box.index + 1)} · {title}</span>
    </button>
    <button type="button" data-canvas-control className="canvas-like" aria-pressed={item.likedByMe}
      aria-label={`${item.likedByMe ? "取消赞" : "点赞"}，当前 ${item.likeCount} 个赞`} onClick={() => toggleLike(item.id)}>
      <span aria-hidden>{item.likedByMe ? "♥" : "♡"}</span> {item.likeCount}
    </button>
  </article>;
}

export default function CanvasMode() {
  const { loadedItems, coverIds, filter, currentId, setCurrentId, setOpenIndex, notifyModeReady, openIndex } = useWall();
  const [touchDevice, setTouchDevice] = useState(false);
  useLayoutEffect(() => {
    const query = window.matchMedia("(hover: none)");
    const sync = () => setTouchDevice(query.matches);
    sync(); query.addEventListener("change", sync);
    document.documentElement.dataset.wallCanvas = "";
    return () => { query.removeEventListener("change", sync); delete document.documentElement.dataset.wallCanvas; };
  }, []);
  // Likes update shared metadata without resetting the geometric layout or camera.
  const geometryKey = JSON.stringify([loadedItems.map(item => [item.id, item.width, item.height, item.createdAt]), coverIds]);
  const layout = useMemo(() => canvasLayout(loadedItems, coverIds), [geometryKey]);
  const byId = useMemo(() => new Map(layout.works.map(work => [work.id, work])), [layout]);
  const home = useMemo(() => {
    const first = layout.regions[0]!;
    return first.id === "cover" ? first : { ...first, h: Math.min(first.h, 800) };
  }, [layout]);
  const storageKey = `bobo-canvas:${JSON.stringify([filter?.tag ?? "", filter?.q ?? "", filter?.sort ?? "new"])}`;
  const lastTap = useRef<{ id: string; time: number } | null>(null);
  const flash = useRef<Animation | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  const lastViewerId = useRef<string | null>(null);
  const currentRef = useRef(currentId);
  currentRef.current = currentId;

  function centered(id: string, pose: CanvasPose, size: CanvasSize) {
    const box = byId.get(id);
    return Boolean(box && Math.hypot((box.x + box.w / 2) * pose.scale + pose.x - size.w / 2,
      (box.y + box.h / 2) * pose.scale + pose.y - size.h / 2) < 45);
  }
  const camera = useCanvasCamera(storageKey, home, layout.bounds, (id, touch) => {
    const box = byId.get(id)!;
    const time = performance.now();
    if (centered(id, camera.poseRef.current, camera.sizeRef.current)) setOpenIndex(box.index);
    else if (lastTap.current?.id === id && time - lastTap.current.time < 350) {
      camera.cameraRef.current?.fly(box, false, () => setCurrentId(id));
    } else if (touch) {
      // A tap selects on touch devices. A second tap performs the same focus flight as double-click.
      setCurrentId(id);
    }
    lastTap.current = { id, time };
  }, (pose, size) => {
    let nearest = currentRef.current;
    let distance = Infinity;
    for (const box of layout.works) {
      const x = (box.x + box.w / 2) * pose.scale + pose.x;
      const y = (box.y + box.h / 2) * pose.scale + pose.y;
      if (x < 0 || x > size.w || y < 0 || y > size.h) continue;
      const next = Math.hypot(x - size.w / 2, y - size.h / 2);
      if (next < distance) { nearest = box.id; distance = next; }
    }
    if (nearest) setCurrentId(nearest);
  });
  const { viewportRef, worldRef, dotsRef, mapFrameRef, snapshot, cameraRef } = camera;
  const { pose, size, busy } = snapshot;
  const visible = layout.works.filter(box => canvasVisible(box, pose, size));

  useLayoutEffect(() => {
    let firstDestination = true;
    const unregister = registerCanvasNavigation(viewportRef.current!, destination => {
      const box = byId.get(destination.itemId);
      if (!box) return;
      const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      const restore = firstDestination && !destination.instant && cameraRef.current?.restored && navigation?.type === "reload";
      firstDestination = false;
      if (restore) return () => {};
      return cameraRef.current!.fly(box, destination.instant, () => {
        setCurrentId(box.id);
        setFlashId(box.id);
        if (flashTimer.current) clearTimeout(flashTimer.current);
        flashTimer.current = setTimeout(() => setFlashId(null), 1200);
        destination.onArrive?.();
      });
    });
    notifyModeReady();
    return () => {
      unregister();
      flash.current?.cancel();
      if (flashTimer.current) clearTimeout(flashTimer.current);
    };
  }, [byId, cameraRef, notifyModeReady, setCurrentId, viewportRef]);

  useEffect(() => {
    if (!flashId || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    flash.current?.cancel();
    flash.current = document.getElementById(plateId(flashId))?.animate([
      { outline: "1px solid var(--color-vermilion)", outlineOffset: "3px" },
      { outline: "1px solid transparent", outlineOffset: "3px" },
    ], { duration: 1200, easing: "ease-out" }) ?? null;
  }, [flashId]);

  // Virtualized works can disappear while the viewer steps through the full index.
  // Bring the final viewed work back before restoring keyboard focus.
  useEffect(() => {
    if (openIndex !== null) { lastViewerId.current = loadedItems[openIndex]?.id ?? null; return; }
    const id = lastViewerId.current;
    if (!id) return;
    lastViewerId.current = null;
    const box = byId.get(id);
    if (box) cameraRef.current?.fly(box, true, () => {
      setCurrentId(id);
      requestAnimationFrame(() => document.getElementById(plateId(id))?.querySelector<HTMLButtonElement>(".canvas-image")?.focus({ preventScroll: true }));
    });
  }, [openIndex, loadedItems, byId, cameraRef, setCurrentId]);

  const mapBounds = { x: layout.bounds.x - 160, y: layout.bounds.y - 160, w: layout.bounds.w + 320, h: layout.bounds.h + 320 };
  function moveMap(event: React.PointerEvent<SVGSVGElement>) {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    cameraRef.current?.moveTo(point);
  }

  return <div id="canvas-viewport" ref={viewportRef} className="canvas-viewport" tabIndex={0} role="region" aria-label="馆藏漫游画布，可拖动平移，滚轮或双指缩放，方向键平移，加减键缩放，零键回到起点">
    <div ref={dotsRef} className="canvas-dots" aria-hidden />
    <div ref={worldRef} className="canvas-world">
      {layout.regions.map(region => <section key={region.id} className="canvas-region" aria-label={region.title}
        style={{ left: region.x, top: region.y, width: region.w, height: region.h }}>
        <h2>{region.title}</h2>
      </section>)}
      {visible.map(box => <CanvasWorkMedia key={box.id} item={loadedItems[box.index]!} box={box} busy={busy} scale={pose.scale} touchDevice={touchDevice}
        active={currentId === box.id && centered(box.id, pose, size)}
        onKeyboardOpen={() => {
          if (centered(box.id, camera.poseRef.current, camera.sizeRef.current)) setOpenIndex(box.index);
          else cameraRef.current?.fly(box, false, () => setCurrentId(box.id));
        }} />)}
    </div>
    <div className="canvas-controls" data-canvas-control role="group" aria-label="漫游控制">
      <output aria-label="缩放比例">{Math.round(pose.scale * 100)}%</output>
      <button type="button" aria-label="缩小画布" onClick={() => cameraRef.current?.zoom(camera.poseRef.current.scale / 1.25)}>−</button>
      <button type="button" aria-label="放大画布" onClick={() => cameraRef.current?.zoom(camera.poseRef.current.scale * 1.25)}>+</button>
      <button type="button" onClick={() => cameraRef.current?.fly(home)}>回到起点</button>
    </div>
    <svg className="canvas-minimap" data-canvas-control viewBox={`${mapBounds.x} ${mapBounds.y} ${mapBounds.w} ${mapBounds.h}`}
      role="img" aria-label="馆藏区域小地图，可点击或拖动移动视口；方向键平移，加减键缩放，零键回到起点" tabIndex={0}
      onKeyDown={event => {
        if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "+", "=", "-", "0"].includes(event.key)) {
          event.preventDefault();
          viewportRef.current?.dispatchEvent(new KeyboardEvent("keydown", { key: event.key, bubbles: false, cancelable: true }));
        }
      }}
      onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); moveMap(event); }}
      onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) moveMap(event); }}
      onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}>
      {layout.regions.map(region => <rect key={region.id} x={region.x} y={region.y} width={region.w} height={region.h} className="canvas-map-region" />)}
      <rect ref={mapFrameRef} width="1" height="1" className="canvas-map-viewport" />
    </svg>
  </div>;
}
