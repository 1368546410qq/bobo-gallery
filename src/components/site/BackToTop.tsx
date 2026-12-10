"use client";

import { useEffect, useState, type ReactNode } from "react";

/** A quiet 回到顶部 control; only mounted once it is actually useful. */
export function BackToTop({ children }: { children?: ReactNode }) {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const onScroll = () => setShown(window.scrollY > 800);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="gallery-float fixed bottom-6 right-6 z-40 flex items-center gap-2">
      {children}
      {shown ? (
        <button
          type="button"
          onClick={() => window.scrollTo({
            top: 0,
            behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
          })}
          aria-label="回到顶部"
          className="border border-hair bg-ink/90 px-3 py-2 font-mono-label text-[10px] tracking-[0.08em] text-bone-dim backdrop-blur-[2px] hover:border-bone-dim hover:text-bone"
        >
          ↑ 顶部
        </button>
      ) : null}
    </div>
  );
}
