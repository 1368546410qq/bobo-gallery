"use client";

import { useEffect, useRef } from "react";

export function AnimatedTitle({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || !("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    element.dataset.ready = "true";
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        element.dataset.visible = "true";
        observer.disconnect();
      }
    }, { threshold: .1 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <span ref={ref} className="animated-title" aria-label={text}>
    {Array.from(text).map((character, index) => <span key={index} className="animated-title-mask" aria-hidden="true">
      <span className="animated-title-character" style={{ animationDelay: `${Math.min(index * 25, 300)}ms` }}>{character === " " ? "\u00a0" : character}</span>
    </span>)}
  </span>;
}
