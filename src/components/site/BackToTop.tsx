"use client";

import { useEffect, useState } from "react";

/** A quiet 回到顶部 control; only mounted once it is actually useful. */
export function BackToTop() {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const onScroll = () => setShown(window.scrollY > 800);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!shown) return null;

  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      aria-label="回到顶部"
      className="fixed bottom-6 right-6 z-40 border border-hair bg-ink/90 px-3 py-2 font-mono-label text-[10px] tracking-[0.08em] text-bone-dim backdrop-blur-[2px] hover:border-bone-dim hover:text-bone"
    >
      ↑ 顶部
    </button>
  );
}
