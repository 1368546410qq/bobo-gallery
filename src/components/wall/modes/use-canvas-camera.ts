import { useEffectEvent, useLayoutEffect, useRef } from "react";
import { cardPose, clamp, DEG, offsetFrom, visibility, wrap, type Camera, type Layout } from "./canvas-layout";

const HOME: Camera = { position: 0, pitch: -4, zoom: 0 };
const SPEED = .28; // works per second
const mix = (a: number, b: number, t: number) => Math.abs(a - b) < .001 ? b : a + (b - a) * t;

type Options = {
  count: number; layout: Layout; auto: boolean; paused: boolean;
  restored?: Camera; onFront: (index: number) => void;
};

export function useCanvasCamera(options: Options) {
  const surface = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const camera = useRef<ReturnType<typeof createCamera> | null>(null);
  const report = useEffectEvent(options.onFront);
  const { count, layout, auto, paused } = options;
  const create = useEffectEvent(() => createCamera(surface.current!, stage.current!, options, report));
  useLayoutEffect(() => {
    const controller = camera.current = create();
    return () => controller.destroy();
  }, [count]);
  useLayoutEffect(() => { camera.current?.configure(layout, auto, paused); }, [layout, auto, paused]);
  // Position newly mounted prints before paint, including instant jumps behind the lightbox.
  useLayoutEffect(() => { camera.current?.paint(); });
  return { surface, stage, camera };
}

function createCamera(surface: HTMLElement, stage: HTMLElement, options: Options, report: Options["onFront"]) {
  const { count } = options;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const view = { ...(options.restored ?? HOME) };
  const target = { ...view };
  let layout = options.layout, previousLayout = layout, morph = 1;
  let auto = options.auto, paused = options.paused;
  let frame = 0, last = 0, front = -1, resumeAt = 0;
  let vx = 0, vy = 0, scale = 1, fit = 1, drag = 0, lastMove = 0;
  const pointers = new Map<number, PointerEvent>();
  const controller = new AbortController();
  const { signal } = controller;

  function schedule() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
  }
  function paint() {
    stage.style.transform = `translateZ(${view.zoom}px) scale3d(${scale},${scale},${scale}) rotateX(${view.pitch}deg)`;
    const pitch = view.pitch * DEG;
    for (const node of stage.children as HTMLCollectionOf<HTMLElement>) {
      const offset = offsetFrom(Number(node.dataset.index), view.position, count);
      const opacity = visibility(offset, count);
      node.style.opacity = opacity.toFixed(3);
      node.style.visibility = opacity ? "visible" : "hidden";
      node.style.pointerEvents = opacity < .18 ? "none" : "";
      if (!opacity) continue;
      const card = cardPose(layout, offset);
      if (morph < 1) {
        const old = cardPose(previousLayout, offset);
        for (const key of ["x", "y", "z", "angle", "tilt"] as const) card[key] = mix(old[key], card[key], morph);
      }
      const depth = card.y * Math.sin(pitch) + card.z * Math.cos(pitch);
      const normal = Math.cos(card.angle * DEG) * Math.cos(card.tilt * DEG) * Math.cos(pitch)
        - Math.sin(card.tilt * DEG) * Math.sin(pitch);
      node.toggleAttribute("data-back", normal < 0);
      node.style.transform = `translate3d(${card.x}px,${card.y}px,${card.z}px) rotateY(${card.angle}deg) rotateX(${card.tilt}deg)`;
      node.style.setProperty("--shade", clamp(.26 - depth * .00062, 0, .58).toFixed(2));
    }
  }
  function draw(now: number, instant = false) {
    frame = 0;
    const dt = clamp((now - last) / 1000, 0, .05);
    last = now;
    const cruising = auto && !paused && !pointers.size && count > 1;
    if (cruising && now >= resumeAt) target.position += SPEED * dt;
    if (motion.matches) vx = vy = 0;
    if (!paused && !pointers.size) {
      target.position += vx * dt;
      target.pitch += vy * dt;
      vx *= Math.pow(.93, dt * 60);
      vy *= Math.pow(.92, dt * 60);
      if (Math.abs(vx) < .01) vx = 0;
      if (Math.abs(vy) < .1) vy = 0;
    }
    if (count === 1) target.position = 0;
    const pitchLimit = layout === "sphere" ? 65 : 28;
    target.pitch = clamp(target.pitch, -pitchLimit, pitchLimit);
    target.zoom = clamp(target.zoom, -520, 340);
    const t = instant || motion.matches ? 1 : 1 - Math.pow(.88, dt * 60);
    scale = mix(scale, fit, t);
    morph = mix(morph, 1, t);
    for (const key of ["position", "pitch", "zoom"] as const) view[key] = mix(view[key], target[key], t);
    paint();
    const nearest = wrap(Math.round(view.position), count);
    if (nearest !== front) { front = nearest; report(front); }
    const moving = view.position !== target.position || view.pitch !== target.pitch || view.zoom !== target.zoom;
    if (!paused && (cruising || moving || morph < 1 || scale !== fit || vx || vy)) schedule();
    else last = 0;
  }
  function snap() {
    cancelAnimationFrame(frame);
    last = performance.now();
    draw(last, true);
  }
  function stop() { vx = vy = 0; resumeAt = performance.now() + 1800; }
  function resize() {
    const height = layout === "sphere" ? 1020 : layout === "helix" ? 850 : 510;
    const width = layout === "sphere" ? 900 : layout === "helix" ? 720 : 490;
    fit = Math.max(.32, Math.min(surface.clientWidth <= 768 ? .74 : 1,
      surface.clientWidth / width, (surface.clientHeight - 94) / height));
    schedule();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(surface);
  resize();
  snap();
  document.addEventListener("visibilitychange", () => { last = 0; schedule(); }, { signal });
  surface.addEventListener("wheel", event => {
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? surface.clientHeight : 1;
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    stop();
    if (event.ctrlKey || event.metaKey) target.zoom -= delta * unit * 1.5;
    else target.position += clamp(delta * unit / 140, -4, 4);
    schedule();
  }, { passive: false, signal });
  surface.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !(event.target instanceof Element) || event.target.closest(".orbit-like")) return;
    if (!pointers.size) drag = 0;
    else drag = 6;
    pointers.set(event.pointerId, event);
    event.target.setPointerCapture(event.pointerId);
    stop();
  }, { signal });
  surface.addEventListener("pointermove", event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    pointers.set(event.pointerId, event);
    const other = Array.from(pointers.values()).find(p => p.pointerId !== event.pointerId);
    if (other) {
      const distance = (p: PointerEvent) => Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY);
      target.zoom += (distance(event) - distance(previous)) * 2.2;
    } else {
      const dx = event.clientX - previous.clientX, dy = event.clientY - previous.clientY;
      drag += Math.hypot(dx, dy);
      const shift = -dx / (event.pointerType === "touch" ? 110 : 150), pitch = -dy * .16;
      target.position += shift; target.pitch += pitch;
      const speed = 500 / Math.max(8, event.timeStamp - previous.timeStamp);
      vx = clamp(shift * speed, -10, 10); vy = clamp(pitch * speed, -120, 120);
      lastMove = event.timeStamp;
    }
    if (drag >= 6) surface.dataset.dragging = "";
    schedule();
  }, { signal });
  function release(event: PointerEvent) {
    if (!pointers.delete(event.pointerId)) return;
    if (!pointers.size) delete surface.dataset.dragging;
    if (event.timeStamp - lastMove > 90 || motion.matches || drag < 6 || event.type !== "pointerup") vx = vy = 0;
    schedule();
  }
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) surface.addEventListener(type, release, { signal });
  surface.addEventListener("click", event => {
    if (event.detail && drag >= 6 && !(event.target as Element).closest(".orbit-like")) event.stopPropagation();
  }, { capture: true, signal });
  return {
    view, paint,
    configure(next: Layout, rotate: boolean, freeze: boolean) {
      if (rotate && !auto) resumeAt = 0;
      auto = rotate; paused = freeze;
      if (layout !== next) {
        previousLayout = layout;
        layout = next;
        morph = 0;
        resize();
        stop();
        target.pitch = HOME.pitch;
      }
      if (freeze) { stop(); Object.assign(target, view); }
      schedule();
    },
    focus(index: number) {
      stop();
      target.position = index;
      target.pitch = 0;
      snap();
    },
    step(delta: number) {
      stop();
      target.position = Math.round(target.position) + delta;
      schedule();
    },
    adjust(pitch: number, zoom: number) {
      target.pitch += pitch; target.zoom += zoom; schedule();
    },
    reset() {
      stop();
      Object.assign(target, HOME, { position: Math.round(view.position) });
      schedule();
    },
    destroy() {
      cancelAnimationFrame(frame); observer.disconnect(); controller.abort(); delete surface.dataset.dragging;
    },
  };
}
