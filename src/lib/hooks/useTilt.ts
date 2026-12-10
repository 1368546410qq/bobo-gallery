"use client";

import { useCallback, useRef, useState } from "react";

export type Tilt = {
  onPointerMove: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerLeave: () => void;
  style: React.CSSProperties;
};

/**
 * Pointer-tracked 3D tilt. Only transform is animated, so it stays on the compositor;
 * the caller decides whether motion is allowed at all.
 */
export function useTilt(enabled: boolean, maxDegrees = 5): Tilt {
  const frame = useRef<number | null>(null);
  const [transform, setTransform] = useState("");

  const onPointerMove = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (!enabled) return;
      const el = event.currentTarget;
      const rect = el.getBoundingClientRect();
      const px = (event.clientX - rect.left) / rect.width - 0.5;
      const py = (event.clientY - rect.top) / rect.height - 0.5;
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => {
        setTransform(
          `perspective(1200px) rotateX(${(-py * maxDegrees * 2).toFixed(2)}deg) rotateY(${(px * maxDegrees * 2).toFixed(2)}deg)`,
        );
      });
    },
    [enabled, maxDegrees],
  );

  const onPointerLeave = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    setTransform("");
  }, []);

  return {
    onPointerMove,
    onPointerLeave,
    style: {
      transform: transform || undefined,
      transition: transform ? "transform 80ms linear" : "transform 320ms cubic-bezier(0.22, 1, 0.36, 1)",
      willChange: "transform",
    },
  };
}
