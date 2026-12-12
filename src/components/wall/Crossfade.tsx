"use client";

import { useLayoutEffect, useState, type ReactNode } from "react";
import { preload } from "react-dom";

export const CROSSFADE_MS = 700;

type Slide = { id: string; image: string };

/** Keeps the previous frame underneath the incoming one until its fade completes. */
export function Crossfade<T extends Slide>({ slide, next, reduced, children }: {
  slide: T;
  next?: Slide;
  reduced: boolean;
  children: (entry: T, active: boolean) => ReactNode;
}) {
  const [current, setCurrent] = useState(slide);
  const [outgoing, setOutgoing] = useState<T | null>(null);
  if (current.id !== slide.id) {
    setCurrent(slide);
    setOutgoing(reduced ? null : current);
  }

  useLayoutEffect(() => {
    if (!outgoing || reduced) return;
    const timer = window.setTimeout(() => setOutgoing(null), CROSSFADE_MS);
    return () => window.clearTimeout(timer);
  }, [outgoing, reduced]);

  if (next) preload(next.image, { as: "image", fetchPriority: "low" });

  return (
    <>
      {outgoing && !reduced ? (
        <span key={outgoing.id} className="exhibit-frame" aria-hidden>
          {children(outgoing, false)}
        </span>
      ) : null}
      <span key={slide.id} className={`exhibit-frame${outgoing && !reduced ? " exhibit-frame-incoming" : ""}`}>
        {children(slide, true)}
      </span>
    </>
  );
}
