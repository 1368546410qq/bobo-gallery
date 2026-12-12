"use client";

import { useEffect, useRef } from "react";
import { createPlaybackPool, isPlaybackEligible, viewportBandMargin, type Playback } from "./plate-playback";

const playbackPool = createPlaybackPool();
const centerTargets = new Map<Element, (centered: boolean) => void>();
let centerObserver: IntersectionObserver | undefined;
let bandHeight = 0;

function updateCenterObserver() {
  const height = document.documentElement.clientHeight;
  if (centerObserver && bandHeight === height) return;
  centerObserver?.disconnect();
  bandHeight = height;
  centerObserver = new IntersectionObserver((entries, observer) => {
    if (observer !== centerObserver) return;
    for (const entry of entries) centerTargets.get(entry.target)?.(entry.isIntersecting);
  }, { rootMargin: viewportBandMargin(height) });
  for (const target of centerTargets.keys()) centerObserver.observe(target);
}

function watchCenter(target: Element, onChange: (centered: boolean) => void) {
  centerTargets.set(target, onChange);
  if (centerObserver) centerObserver.observe(target);
  else {
    updateCenterObserver();
    window.addEventListener("resize", updateCenterObserver);
  }
  return () => {
    centerObserver?.unobserve(target);
    centerTargets.delete(target);
    if (centerTargets.size) return;
    centerObserver?.disconnect();
    centerObserver = undefined;
    window.removeEventListener("resize", updateCenterObserver);
  };
}

export function usePlatePlayback(loop: string | null, near: boolean, currentScreen = false) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const centerRef = useRef<HTMLSpanElement>(null);
  const mouseInside = useRef(false);
  const notifyHover = useRef<(entering?: boolean) => void>(null);

  useEffect(() => {
    const video = videoRef.current;
    const center = centerRef.current;
    if (!near || !loop || !video || !center) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const hover = window.matchMedia("(hover: hover)");
    let unwatch: (() => void) | undefined;
    let centered = false;
    let attempt = 0;

    const player: Playback = {
      start() {
        const current = ++attempt;
        video.muted = true;
        void video.play().then(() => {
          if (current === attempt) video.dataset.playing = "true";
        }, () => {
          // A superseded play() can reject after a subsequent admission.
          if (current === attempt) playbackPool.release(player);
        });
      },
      stop() {
        attempt++;
        video.pause();
        delete video.dataset.playing;
      },
    };

    function sync(entering = false) {
      const hovered = hover.matches && mouseInside.current;
      if (isPlaybackEligible(hovered, centered, reduced.matches)) playbackPool.request(player, entering && hovered);
      else playbackPool.release(player);
    }

    const syncMotionPreference = () => {
      unwatch?.();
      centered = currentScreen;
      unwatch = reduced.matches || currentScreen ? undefined : watchCenter(center, (inBand) => {
        centered = inBand;
        sync();
      });
      sync();
    };
    const syncHoverPreference = () => sync();
    notifyHover.current = sync;
    reduced.addEventListener("change", syncMotionPreference);
    hover.addEventListener("change", syncHoverPreference);
    syncMotionPreference();

    return () => {
      notifyHover.current = null;
      reduced.removeEventListener("change", syncMotionPreference);
      hover.removeEventListener("change", syncHoverPreference);
      unwatch?.();
      playbackPool.release(player);
    };
  }, [loop, near, currentScreen]);

  function setMouseInside(inside: boolean) {
    if (mouseInside.current === inside) return;
    mouseInside.current = inside;
    notifyHover.current?.(inside);
  }

  return { videoRef, centerRef, setMouseInside };
}
