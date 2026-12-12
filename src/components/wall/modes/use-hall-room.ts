import { useEffectEvent, useLayoutEffect, useRef } from "react";
import { hallOffset, hallPosition, nearestHallWork, type HallWorkBox } from "./hall-model";
import { HALL_DESKTOP_QUERY } from "./hall-navigation";

type Measurement = { top: number; travel: number; width: number; height: number; roomHeight: number; works: HallWorkBox[] };

export function useHallRoom(count: number, onCurrent: (index: number) => void, onNearEnd: () => void) {
  const roomRef = useRef<HTMLElement>(null);
  const reportCurrent = useEffectEvent(onCurrent);
  const reportEnd = useEffectEvent(onNearEnd);
  useLayoutEffect(() => {
    const room = roomRef.current!;
    const viewport = room.querySelector<HTMLElement>(".hall-viewport")!;
    const track = room.querySelector<HTMLElement>(".hall-track")!;
    const progress = room.querySelector<HTMLElement>(".hall-progress-fill")!;
    const works = Array.from(track.querySelectorAll<HTMLElement>(".hall-work"));
    const desktopQuery = window.matchMedia(HALL_DESKTOP_QUERY);
    const cssTimeline = CSS.supports("animation-timeline: view()") && CSS.supports("animation-range: contain 0% contain 100%");
    let measurement: Measurement;
    let frame = 0;
    let visible = false;
    let previous = -1;
    let lastScroll = -1;
    let lastOffset = 0;
    let lastWorkCenter = 0;
    let lastRoomHeight = 0;

    function update(force = false) {
      const { top, travel, width, height, roomHeight, works: boxes } = measurement;
      const scroll = window.scrollY;
      const desktop = desktopQuery.matches;
      const offset = desktop ? hallOffset(scroll, top, travel) : viewport.scrollLeft;
      if (!force && scroll === lastScroll && offset === lastOffset) return;
      if (desktop && !cssTimeline) track.style.transform = `translate3d(${-offset}px,0,0)`;
      progress.style.transform = `scaleX(${travel ? offset / travel : 1})`;
      const inRoom = desktop ? scroll >= top - height / 2 && scroll <= top + travel + height / 2
        : top - scroll < height * .5 && top - scroll + roomHeight > height * .5;
      if (inRoom) {
        const next = nearestHallWork(boxes, offset, width);
        if (next >= 0) {
          previous = next;
          reportCurrent(next);
        }
        if (offset >= travel - width * 1.5) reportEnd();
      } else previous = -1;
      lastScroll = scroll;
      lastOffset = offset;
      if (previous >= 0) lastWorkCenter = boxes[previous]!.left + boxes[previous]!.width / 2;
    }

    function measure() {
      const old = measurement;
      const desktop = desktopQuery.matches;
      const width = viewport.clientWidth;
      const height = window.innerHeight;
      const boxes = works.map(work => ({ left: work.offsetLeft, width: work.offsetWidth }));
      const travel = Math.max(0, track.scrollWidth - width);
      room.style.setProperty("--hall-travel", `${travel}px`);
      room.style.height = desktop ? `${travel + height}px` : "auto";
      track.style.removeProperty("transform");
      const top = room.getBoundingClientRect().top + window.scrollY;
      measurement = { top, travel, width, height, roomHeight: room.offsetHeight, works: boxes };
      // Resize can move the active hall because earlier rooms also change height.
      // Preserve its centered work, including a partial offset between two works.
      if (old && visible && previous >= 0 && lastScroll >= old.top && lastScroll <= old.top + old.travel) {
        const work = boxes[previous]!;
        const center = work.left + work.width / 2;
        const wanted = Math.max(0, Math.min(travel, lastOffset + center - lastWorkCenter - (width - old.width) / 2));
        if (desktop) window.scrollTo({ top: top + wanted, behavior: "instant" });
        else viewport.scrollLeft = hallPosition(work, width, travel);
      }
      lastRoomHeight = room.offsetHeight;
      update(true);
    }
    function tick() {
      update();
      frame = window.requestAnimationFrame(tick);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry!.isIntersecting;
      if (visible && !frame) {
        // Earlier rooms can grow while this one is offscreen.
        measurement.top = room.getBoundingClientRect().top + window.scrollY;
        frame = window.requestAnimationFrame(tick);
      }
      if (!visible) { window.cancelAnimationFrame(frame); frame = 0; }
    });
    measure();
    observer.observe(room);
    const resize = new ResizeObserver(() => {
      if (measurement.width !== viewport.clientWidth || measurement.height !== window.innerHeight ||
          measurement.works.some((box, i) => box.width !== works[i]!.offsetWidth) || lastRoomHeight !== room.offsetHeight ||
          Math.abs(measurement.top - room.getBoundingClientRect().top - window.scrollY) > 1) measure();
    });
    resize.observe(viewport);
    resize.observe(track);
    resize.observe(room.parentElement!);
    window.addEventListener("resize", measure);
    desktopQuery.addEventListener("change", measure);
    return () => {
      observer.disconnect();
      resize.disconnect();
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
      desktopQuery.removeEventListener("change", measure);
    };
  }, [count]);
  return roomRef;
}
