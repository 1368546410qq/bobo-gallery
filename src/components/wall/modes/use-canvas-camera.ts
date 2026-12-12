import { useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { fitCanvasBox, zoomCanvasAt, type CanvasBox, type CanvasPose, type CanvasSize } from "./canvas-layout";

type Point = { x: number; y: number };
type Pointer = Point & { startX: number; startY: number; itemId: string | null };
const initialPose: CanvasPose = { x: 0, y: 0, scale: 1 };
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function useCanvasCamera(storageKey: string, home: CanvasBox, bounds: CanvasBox,
  onTap: (id: string, touch: boolean) => void, onPose: (pose: CanvasPose, size: CanvasSize) => void) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const dotsRef = useRef<HTMLDivElement>(null);
  const mapFrameRef = useRef<SVGRectElement>(null);
  const poseRef = useRef(initialPose);
  const sizeRef = useRef<CanvasSize>({ w: 1, h: 1 });
  const cameraRef = useRef<ReturnType<typeof createCamera> | null>(null);
  const [snapshot, setSnapshot] = useState({ pose: initialPose, size: sizeRef.current, busy: true });
  const tap = useEffectEvent(onTap);
  const reportPose = useEffectEvent(onPose);

  function createCamera() {
    const viewport = viewportRef.current!;
    let rect = viewport.getBoundingClientRect();
    let frame = 0;
    let idle = 0;
    let saved = 0;
    let lastRender = 0;
    let busy = false;
    let dragged = false;
    let velocity = { x: 0, y: 0 };
    let lastTime = 0;
    const pointers = new Map<number, Pointer>();

    function storePose() {
      try { window.sessionStorage.setItem(storageKey, JSON.stringify(poseRef.current)); } catch { /* Storage is optional. */ }
    }
    function render(force = false) {
      const time = performance.now();
      if (force || time - lastRender > 80) {
        lastRender = time;
        setSnapshot({ pose: { ...poseRef.current }, size: { ...sizeRef.current }, busy });
        reportPose(poseRef.current, sizeRef.current);
      }
    }
    function apply(pose: CanvasPose) {
      poseRef.current = pose;
      const { x, y, scale } = pose;
      worldRef.current!.style.transform = `translate3d(${x}px,${y}px,0) scale(${scale})`;
      worldRef.current!.style.setProperty("--canvas-title-scale", String(Math.max(1, .7 / scale)));
      const step = 40 * scale;
      dotsRef.current!.style.transform = `translate3d(${x % step - step}px,${y % step - step}px,0) scale(${scale})`;
      const map = mapFrameRef.current;
      if (map) {
        const left = -x / scale;
        const top = -y / scale;
        map.style.transform = `translate(${left}px,${top}px) scale(${sizeRef.current.w / scale},${sizeRef.current.h / scale})`;
      }
      render();
    }
    function settle() {
      busy = false;
      render(true);
      window.clearTimeout(saved);
      saved = window.setTimeout(storePose, 160);
    }
    function stop() {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(idle);
      frame = 0;
    }
    function fly(box: CanvasBox, instant = false, onArrive?: () => void) {
      stop();
      const from = { ...poseRef.current };
      const to = fitCanvasBox(box, sizeRef.current);
      if (instant || reducedMotion()) {
        apply(to); settle(); onArrive?.(); return () => {};
      }
      busy = true;
      render(true);
      const start = performance.now();
      function step(time: number) {
        const progress = Math.min(1, (time - start) / 420);
        const amount = 1 - Math.pow(1 - progress, 3);
        apply({ x: from.x + (to.x - from.x) * amount, y: from.y + (to.y - from.y) * amount, scale: from.scale + (to.scale - from.scale) * amount });
        if (progress < 1) frame = requestAnimationFrame(step);
        else { frame = 0; settle(); onArrive?.(); }
      }
      frame = requestAnimationFrame(step);
      return stop;
    }
    function refresh() {
      const previous = sizeRef.current;
      rect = viewport.getBoundingClientRect();
      sizeRef.current = { w: rect.width, h: rect.height };
      if (previous.w > 1) apply({ ...poseRef.current, x: poseRef.current.x + (rect.width - previous.w) / 2, y: poseRef.current.y + (rect.height - previous.h) / 2 });
      render(true);
    }
    function zoom(scale: number, origin = { x: rect.width / 2, y: rect.height / 2 }) {
      stop(); busy = true;
      apply(zoomCanvasAt(poseRef.current, origin, scale));
      idle = window.setTimeout(settle, 160);
    }
    function wheel(event: WheelEvent) {
      event.preventDefault();
      const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1;
      const factor = Math.exp(-event.deltaY * units * (event.ctrlKey ? .008 : .0015));
      zoom(poseRef.current.scale * factor, { x: event.clientX - rect.left, y: event.clientY - rect.top });
    }
    function local(event: PointerEvent): Point { return { x: event.clientX - rect.left, y: event.clientY - rect.top }; }
    function down(event: PointerEvent) {
      if (event.button !== 0 || (event.target instanceof Element && event.target.closest("[data-canvas-control]"))) return;
      stop();
      const point = local(event);
      const itemId = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-canvas-item]")?.dataset.canvasItem ?? null : null;
      if (!pointers.size) { dragged = false; velocity = { x: 0, y: 0 }; }
      else dragged = true;
      pointers.set(event.pointerId, { ...point, startX: point.x, startY: point.y, itemId });
      viewport.setPointerCapture(event.pointerId);
      viewport.focus({ preventScroll: true });
      lastTime = performance.now();
    }
    function move(event: PointerEvent) {
      const old = pointers.get(event.pointerId);
      if (!old) return;
      const point = local(event);
      const dx = point.x - old.x;
      const dy = point.y - old.y;
      const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)?.[1];
      if (other) {
        const origin = { x: (old.x + other.x) / 2, y: (old.y + other.y) / 2 };
        const before = Math.hypot(old.x - other.x, old.y - other.y);
        const after = Math.hypot(point.x - other.x, point.y - other.y);
        const pose = zoomCanvasAt(poseRef.current, origin, poseRef.current.scale * after / Math.max(1, before));
        busy = true; dragged = true;
        apply({ ...pose, x: pose.x + dx / 2, y: pose.y + dy / 2 });
      } else if (dragged || Math.hypot(point.x - old.startX, point.y - old.startY) > 5) {
        const elapsed = Math.max(1, performance.now() - lastTime);
        velocity = { x: dx / elapsed, y: dy / elapsed };
        busy = true; dragged = true;
        apply({ ...poseRef.current, x: poseRef.current.x + dx, y: poseRef.current.y + dy });
      }
      pointers.set(event.pointerId, { ...old, ...point });
      lastTime = performance.now();
    }
    function up(event: PointerEvent) {
      const pointer = pointers.get(event.pointerId);
      if (!pointer) return;
      pointers.delete(event.pointerId);
      if (viewport.hasPointerCapture(event.pointerId)) viewport.releasePointerCapture(event.pointerId);
      if (pointers.size) { velocity = { x: 0, y: 0 }; return; }
      if (event.type === "pointercancel") { settle(); return; }
      if (!dragged) { settle(); if (pointer.itemId) tap(pointer.itemId, event.pointerType === "touch"); return; }
      if (reducedMotion() || performance.now() - lastTime > 80) { settle(); return; }
      let previous = performance.now();
      function coast(time: number) {
        const elapsed = Math.min(32, time - previous);
        previous = time;
        const decay = Math.exp(-elapsed / 180);
        velocity.x *= decay; velocity.y *= decay;
        apply({ ...poseRef.current, x: poseRef.current.x + velocity.x * elapsed, y: poseRef.current.y + velocity.y * elapsed });
        if (Math.hypot(velocity.x, velocity.y) > .025) frame = requestAnimationFrame(coast);
        else { frame = 0; settle(); }
      }
      frame = requestAnimationFrame(coast);
    }
    function key(event: KeyboardEvent) {
      if (event.target instanceof Element && event.target.closest("[data-canvas-control]")) return;
      const directions: Record<string, Point> = { ArrowLeft: { x: 100, y: 0 }, ArrowRight: { x: -100, y: 0 }, ArrowUp: { x: 0, y: 100 }, ArrowDown: { x: 0, y: -100 } };
      const delta = directions[event.key];
      if (delta) { event.preventDefault(); stop(); apply({ ...poseRef.current, x: poseRef.current.x + delta.x, y: poseRef.current.y + delta.y }); settle(); }
      else if (event.key === "+" || event.key === "=" || event.key === "-") {
        event.preventDefault(); zoom(poseRef.current.scale * (event.key === "-" ? .8 : 1.25));
      } else if (event.key === "0") { event.preventDefault(); fly(home); }
    }
    refresh();
    let restored: CanvasPose | null = null;
    try {
      const value = JSON.parse(window.sessionStorage.getItem(storageKey) ?? "null") as CanvasPose | null;
      if (value && Number.isFinite(value.x) && Number.isFinite(value.y) && value.scale >= .2 && value.scale <= 2.5) restored = value;
    } catch { /* Corrupt saved data falls back to the opening group. */ }
    apply(restored ?? fitCanvasBox(home, sizeRef.current));
    settle();
    viewport.addEventListener("wheel", wheel, { passive: false });
    viewport.addEventListener("pointerdown", down);
    viewport.addEventListener("pointermove", move);
    viewport.addEventListener("pointerup", up);
    viewport.addEventListener("pointercancel", up);
    viewport.addEventListener("keydown", key);
    const resize = new ResizeObserver(refresh);
    resize.observe(viewport);
    function cancelMotion() { if (document.hidden) { stop(); settle(); } }
    document.addEventListener("visibilitychange", cancelMotion);
    window.addEventListener("pagehide", storePose);
    return {
      fly, zoom, restored: Boolean(restored),
      moveTo(point: Point) { stop(); apply({ ...poseRef.current, x: sizeRef.current.w / 2 - point.x * poseRef.current.scale, y: sizeRef.current.h / 2 - point.y * poseRef.current.scale }); settle(); },
      destroy() {
        stop(); window.clearTimeout(saved); storePose(); resize.disconnect();
        viewport.removeEventListener("wheel", wheel);
        viewport.removeEventListener("pointerdown", down); viewport.removeEventListener("pointermove", move);
        viewport.removeEventListener("pointerup", up); viewport.removeEventListener("pointercancel", up);
        viewport.removeEventListener("keydown", key);
        document.removeEventListener("visibilitychange", cancelMotion); window.removeEventListener("pagehide", storePose);
      },
    };
  }

  useLayoutEffect(() => {
    const camera = createCamera();
    cameraRef.current = camera;
    return () => { camera.destroy(); cameraRef.current = null; };
  }, [storageKey, home, bounds]);
  return { viewportRef, worldRef, dotsRef, mapFrameRef, poseRef, sizeRef, cameraRef, snapshot };
}
