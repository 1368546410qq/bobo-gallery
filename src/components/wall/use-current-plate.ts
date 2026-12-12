import { useCallback, useEffect, useRef, useState } from "react";
import type { WallItem } from "@/lib/query";
import { nearestIndexItem } from "./index-model";
import { plateId } from "./plate-anchor";

const thresholds = Array.from({ length: 21 }, (_, i) => i / 20);

export function useCurrentPlate(items: readonly WallItem[], anchorMode: string | null, activeCoverId: string | null) {
  const [currentId, setCurrentId] = useState<string | null>(items[0]?.id ?? null);
  const pin = useRef<{ id: string; top: number } | null>(null);

  const selectArrived = useCallback((id: string) => {
    const plate = document.getElementById(plateId(id));
    if (!plate) return;
    pin.current = { id, top: plate.getBoundingClientRect().top };
    setCurrentId(id);
  }, []);

  useEffect(() => {
    if (!anchorMode || !items.length) return;
    const order = new Map<Element, { id: string; index: number }>();
    items.forEach(({ id }, index) => {
      const element = document.getElementById(plateId(id));
      if (element) order.set(element, { id, index });
    });
    const visible = new Set<Element>();
    let frame = 0;
    function check() {
      frame = 0;
      const fixed = pin.current;
      if (fixed) {
        const plate = document.getElementById(plateId(fixed.id));
        if (plate && Math.abs(plate.getBoundingClientRect().top - fixed.top) < 12) return;
        pin.current = null;
      }
      const nearest = nearestIndexItem(Array.from(visible, (element) => {
        const { top, bottom, left, right } = element.getBoundingClientRect();
        return { ...order.get(element)!, top, bottom, left, right };
      }), { top: 41, bottom: window.innerHeight, width: document.documentElement.clientWidth });
      if (nearest) setCurrentId(nearest);
    }
    function scheduleCheck() {
      if (!frame) frame = window.requestAnimationFrame(check);
    }
    const viewport = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target);
        else visible.delete(entry.target);
      }
      scheduleCheck();
    }, { rootMargin: "-41px 0px 0px", threshold: thresholds });

    let center: IntersectionObserver | undefined;
    function observeCenter() {
      center?.disconnect();
      const inset = Math.round((window.innerHeight - 41) * 0.25);
      // The center band also wakes the comparison when a plate is fully in view.
      center = new IntersectionObserver(scheduleCheck, {
        rootMargin: `-${41 + inset}px 0px -${inset}px`,
        threshold: thresholds,
      });
      for (const element of order.keys()) center.observe(element);
      scheduleCheck();
    }
    for (const element of order.keys()) viewport.observe(element);
    observeCenter();
    window.addEventListener("resize", observeCenter);
    return () => {
      viewport.disconnect();
      center?.disconnect();
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", observeCenter);
    };
  }, [items, anchorMode, activeCoverId]);

  return { currentId, setCurrentId, selectArrived };
}
