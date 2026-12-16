"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import type { WallItem } from "@/lib/query";
import { ArtworkImage } from "../ArtworkImage";
import { specimenNo } from "../format";
import { plateId } from "../plate-anchor";
import { usePlatePlayback } from "../use-plate-playback";
import { useWall } from "../wall-context";
import { nearbyIndices, layouts, type Camera, type Layout } from "./canvas-layout";
import { registerCanvasNavigation } from "./canvas-navigation";
import { useCanvasCamera } from "./use-canvas-camera";
import "./canvas-gallery.css";

function Card({ item, index, active, paused }: { item: WallItem; index: number; active: boolean; paused: boolean }) {
  const { toggleLike, setOpenIndex } = useWall();
  const [hover, setHover] = useState(false);
  const playing = !paused && (hover || active);
  const { videoRef, centerRef, setMouseInside } = usePlatePlayback(item.loop, playing, active);
  const title = item.title ?? item.originalName;
  const source = item.preview ?? item.thumb;
  return <article className="orbit-card" id={plateId(item.id)} data-index={index} data-current={active}
    onPointerEnter={e => { if (e.pointerType === "mouse") { setHover(true); setMouseInside(true); } }}
    onPointerLeave={() => { setHover(false); setMouseInside(false); }}>
    <div className="orbit-print">
      <button type="button" className="orbit-image" tabIndex={active ? 0 : -1}
        aria-label={`${specimenNo(index + 1)}，${title}，打开灯箱`} onClick={() => setOpenIndex(index)}>
        <ArtworkImage blurDataUrl={item.blurDataUrl} data-item-media={item.id} src={source} alt="" draggable={false}
          decoding="async" onError={e => { if (e.currentTarget.getAttribute("src") !== item.thumb) e.currentTarget.src = item.thumb; }} />
        {playing && item.loop && <>
          <span ref={centerRef} className="plate-center" aria-hidden />
          <video ref={videoRef} data-item-media={item.id} src={item.loop} poster={source} muted playsInline loop preload="none" aria-hidden />
        </>}
        <span className="orbit-sheen" />
        <span className="orbit-caption"><small>{specimenNo(index + 1)}</small><span>{title}</span></span>
      </button>
      <button type="button" className="orbit-like" aria-pressed={item.likedByMe} tabIndex={active ? 0 : -1}
        aria-label={`${item.likedByMe ? "取消赞" : "点赞"}，当前 ${item.likeCount} 个赞`} onClick={() => toggleLike(item.id)}>
        <span aria-hidden>{item.likedByMe ? "♥" : "♡"}</span> {item.likeCount}
      </button>
    </div>
    <img className="orbit-reflection" src={source} draggable={false} alt="" aria-hidden />
  </article>;
}

const icons = {
  expand: "M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5",
  shrink: "M3 8h5V3m8 0v5h5M3 16h5v5m8 0v-5h5",
  eye: "M1 12Q12 -4 23 12Q12 28 1 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  pause: "M8 5v14M16 5v14", play: "M6 4l13 8-13 8Z",
  reset: "M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5",
};
function Icon({ name }: { name: keyof typeof icons }) {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={icons[name]} /></svg>;
}

function restore(key: string, items: readonly WallItem[]) {
  try {
    const data = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (!data || !Object.hasOwn(layouts, data.layout) || ![data.view.position, data.view.pitch, data.view.zoom].every(Number.isFinite)) return;
    const index = items.findIndex(item => item.id === data.id);
    if (index < 0) return;
    const view: Camera = data.view;
    const fraction = view.position - Math.round(view.position);
    return {
      index, layout: data.layout as Layout, view: { ...view, position: index + fraction },
      auto: data.auto === true, hash: data.hash,
    };
  } catch { /* Session storage is optional. */ }
}

export default function CanvasMode() {
  const { loadedItems, filter, setCurrentId, notifyModeReady, openIndex } = useWall();
  const total = loadedItems.length;
  const storageKey = "bobo-orbit:" + JSON.stringify(filter);
  const [saved] = useState(() => restore(storageKey, loadedItems));
  const [layout, setLayout] = useState<Layout>(saved?.layout ?? "ring");
  const [auto, setAuto] = useState(() => typeof window !== "undefined" && (saved?.auto ?? true) && !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [immersive, setImmersive] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [front, setFront] = useState(saved?.index ?? 0);
  const viewer = openIndex !== null;
  const { surface, stage, camera } = useCanvasCamera({
    count: total, layout, auto, paused: viewer, restored: saved?.view,
    onFront(index) { setFront(index); setCurrentId(loadedItems[index].id); },
  });
  // Keep the return target mounted behind the lightbox, including at the wrap point.
  useLayoutEffect(() => { if (openIndex !== null) camera.current?.focus(openIndex); }, [openIndex, camera]);
  const locate = useEffectEvent((id: string) => loadedItems.findIndex(item => item.id === id));
  const save = useEffectEvent(() => {
    const id = loadedItems[front]?.id;
    try { sessionStorage.setItem(storageKey, JSON.stringify({ id, layout, auto, view: camera.current?.view, hash: location.hash })); } catch { /* Optional. */ }
  });
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.wallCanvas = "";
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    let restoring = saved?.hash && saved.hash === location.hash && navigation?.type === "reload";
    const unregister = registerCanvasNavigation(surface.current!, destination => {
      const index = locate(destination.itemId);
      if (index < 0) return;
      if (restoring && !destination.instant && saved?.hash === "#" + plateId(destination.itemId)) {
        restoring = false;
        return () => {};
      }
      restoring = false;
      camera.current?.focus(index);
      const frame = requestAnimationFrame(() => destination.onArrive?.());
      return () => cancelAnimationFrame(frame);
    });
    notifyModeReady();
    const onHide = () => save();
    window.addEventListener("pagehide", onHide);
    return () => {
      save(); unregister(); delete root.dataset.wallCanvas;
      window.removeEventListener("pagehide", onHide);
    };
  }, [surface, camera, notifyModeReady, saved]);

  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => { if (motion.matches) setAuto(false); };
    const syncScreen = () => setFullscreen(!!document.fullscreenElement);
    syncScreen();
    motion.addEventListener("change", syncMotion);
    document.addEventListener("fullscreenchange", syncScreen);
    return () => {
      motion.removeEventListener("change", syncMotion);
      document.removeEventListener("fullscreenchange", syncScreen);
    };
  }, []);
  async function toggleScreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { setImmersive(true); }
  }
  useEffect(() => {
    if (viewer) return;
    function key(event: KeyboardEvent) {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
        (event.target as Element)?.closest("input, textarea, select, [contenteditable], dialog, .home-header, aside")) return;
      switch (event.key) {
        case "ArrowLeft": case "ArrowRight":
          surface.current?.focus({ preventScroll: true });
          camera.current?.step(event.key === "ArrowLeft" ? -1 : 1);
          break;
        case "Enter": case " ":
          if (event.target !== surface.current) return;
          stage.current?.querySelector<HTMLButtonElement>('[data-current="true"] .orbit-image')?.click();
          break;
        case "ArrowUp": case "ArrowDown": camera.current?.adjust(event.key === "ArrowUp" ? 8 : -8, 0); break;
        case "+": case "=": case "-": camera.current?.adjust(0, event.key === "-" ? -100 : 100); break;
        case "0": camera.current?.reset(); break;
        case "Escape": if (!immersive) return; setImmersive(false); break;
        default: return;
      }
      event.preventDefault();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const screenLabel = fullscreen ? "退出全屏" : "全屏";
  const eyeLabel = immersive ? "显示界面" : "沉浸模式";
  const glow = loadedItems[front]?.blurDataUrl;
  return <div className="orbit" data-layout={layout} data-immersive={immersive} data-running={auto && !viewer}>
    {glow && <div key={glow} className="orbit-glow" style={{ backgroundImage: "url(" + JSON.stringify(glow) + ")" }} />}
    <div className="orbit-dust" aria-hidden />
    <div id="canvas-viewport" className="orbit-surface" ref={surface} role="region" tabIndex={0}
      aria-label="三维馆藏漫游，滚轮或拖动连续浏览，Ctrl 加滚轮或双指缩放，左右键切换作品，上下键调整视角，加减键缩放，零键重置">
      <div className="orbit-stage" ref={stage}>
        {nearbyIndices(front, total).map(index => {
          const item = loadedItems[index];
          return <Card key={item.id} item={item} index={index} active={front === index} paused={viewer} />;
        })}
      </div>
    </div>
    <div className="orbit-head">
      {!immersive && <div className="orbit-counter">
        <span>波波 · 3D GALLERY</span>
        <output aria-live="off" aria-label="当前作品">{String(front + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}</output>
      </div>}
      {!immersive && <button type="button" title={screenLabel} aria-label={screenLabel} onClick={toggleScreen}><Icon name={fullscreen ? "shrink" : "expand"} /></button>}
      <button type="button" title={eyeLabel} aria-label={eyeLabel} aria-pressed={immersive} onClick={() => setImmersive(!immersive)}><Icon name="eye" /></button>
    </div>
    {!immersive && <nav className="orbit-dock" aria-label="漫游控制">
      <div role="group" aria-label="空间形态">
        {(Object.keys(layouts) as Layout[]).map(key => <button key={key} type="button" aria-pressed={key === layout} onClick={() => setLayout(key)}>{layouts[key]}</button>)}
      </div>
      {total > 1 && <button type="button" title={auto ? "暂停巡航" : "开始巡航"} aria-label={auto ? "暂停巡航" : "开始巡航"} onClick={() => setAuto(!auto)}>
        <Icon name={auto ? "pause" : "play"} /><span>{auto ? "巡航中" : "已暂停"}</span>
      </button>}
      <button type="button" title="重置视角" aria-label="重置视角" onClick={() => camera.current?.reset()}><Icon name="reset" /><span>重置</span></button>
    </nav>}
  </div>;
}
