export const plateId = (itemId: string): string => `plate-${itemId}`;

export function wallHeaderHeight() {
  return document.getElementById("home-header")?.offsetHeight ?? 41;
}

export function revealPlate(
  element: HTMLElement,
  onArrive?: () => void,
  skipFlash = false,
  instant = false,
  scroll?: { top: number; run: () => void },
): () => void {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scroller = document.scrollingElement;
  const margin = Number.parseFloat(getComputedStyle(element).scrollMarginTop) || 0;
  const current = window.scrollY;
  const max = scroller ? scroller.scrollHeight - scroller.clientHeight : Infinity;
  const target = Math.min(max, Math.max(0, scroll?.top ?? current + element.getBoundingClientRect().top - margin));
  let animation: Animation | undefined;
  let timer: number | undefined;

  function arrive() {
    document.removeEventListener("scrollend", arrive);
    window.clearTimeout(timer);
    onArrive?.();
    if (skipFlash) return;
    if (reduced) {
      element.style.outline = "1px solid var(--color-vermilion)";
      timer = window.setTimeout(() => element.style.removeProperty("outline"), 1200);
      return;
    }
    animation = element.animate(
      [
        { outline: "1px solid var(--color-vermilion)", outlineOffset: "1px" },
        { outline: "1px solid transparent", outlineOffset: "1px" },
      ],
      { duration: 1200, easing: "ease-out" },
    );
  }

  const waitForScroll = !reduced && !instant && Math.abs(target - current) > 1;
  if (waitForScroll) {
    document.addEventListener("scrollend", arrive, { once: true });
    // Older browsers may lack scrollend.
    timer = window.setTimeout(arrive, 1500);
  }
  if (scroll) scroll.run();
  else element.scrollIntoView({ behavior: reduced || instant ? "instant" : "smooth", block: "start" });
  if (!waitForScroll) arrive();

  return () => {
    document.removeEventListener("scrollend", arrive);
    window.clearTimeout(timer);
    animation?.cancel();
    if (reduced && !skipFlash) element.style.removeProperty("outline");
  };
}
