import { afterEach, describe, expect, it, vi } from "vitest";
import { revealPlate } from "./plate-anchor";

describe("reduced-motion jumps", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("jumps instantly and shows a temporary outline without animating it", () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }), scrollY: 0, setTimeout, clearTimeout });
    vi.stubGlobal("document", { scrollingElement: null, removeEventListener: vi.fn() });
    vi.stubGlobal("getComputedStyle", () => ({ scrollMarginTop: "56px" }));
    const plate = {
      getBoundingClientRect: () => ({ top: 300 }),
      scrollIntoView: vi.fn(),
      animate: vi.fn(),
      style: { outline: "", removeProperty: vi.fn() },
    };
    const onArrive = vi.fn();
    const cleanup = revealPlate(plate as unknown as HTMLElement, onArrive);
    expect(plate.scrollIntoView).toHaveBeenCalledWith({ behavior: "instant", block: "start" });
    expect(onArrive).toHaveBeenCalledOnce();
    expect(plate.animate).not.toHaveBeenCalled();
    expect(plate.style.outline).toBe("1px solid var(--color-vermilion)");
    vi.advanceTimersByTime(1200);
    expect(plate.style.removeProperty).toHaveBeenCalledWith("outline");
    cleanup();
  });
});
