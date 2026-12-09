"use client";

import { useEffect, useState } from "react";

export type WallIndexEntry = { id: string; title: string; count: number };

const TRIGGER = "pointer-events-none absolute left-0 top-1/2 h-24 w-px -translate-y-1/2 bg-bone-dim/35 transition-opacity";
const PANEL =
  "no-bar absolute left-0 top-1/2 max-h-[72dvh] w-[268px] -translate-y-1/2 overflow-y-auto border-r border-hair bg-ink/96 py-2 shadow-[8px_0_28px_rgba(0,0,0,0.55)] backdrop-blur-sm transition-opacity duration-200";
const ITEM =
  "block w-full cursor-pointer border-0 bg-transparent px-3 py-[5px] text-left font-serif text-[12px] tracking-[0.04em] text-bone-dim hover:bg-ink-2 hover:text-bone focus-visible:bg-ink-2 focus-visible:text-bone focus-visible:outline-none";

/**
 * The wall is long and dated, so the left edge keeps a 20px hot strip: put the pointer
 * on it and the issue index slides out, or Tab into the same links and it opens for the
 * keyboard. A coarse pointer (touch) gets nothing, because there is no hover to open it.
 */
export function WallIndex({ issues }: { issues: WallIndexEntry[] }) {
  const [hoverable, setHoverable] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(hover: hover) and (pointer: fine) and (min-width: 768px)");
    const sync = () => setHoverable(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  if (!hoverable) return null;

  const jump = (id: string) => {
    setOpen(false);
    const target = document.getElementById(id);
    if (!target) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  };

  return (
    <div
      className="fixed left-0 top-0 z-30 hidden h-dvh w-5 md:block"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        setOpen(false);
        const active = document.activeElement;
        if (active instanceof HTMLElement) active.blur();
      }}
    >
      <span aria-hidden className={TRIGGER + (open ? " opacity-0" : " opacity-100")} />
      <nav
        aria-label="期展索引"
        className={PANEL + (open ? " pointer-events-auto opacity-100" : " pointer-events-none opacity-0")}
      >
        <p className="flex items-baseline justify-between px-3 pb-1.5 font-mono-label text-[9px] tracking-[0.18em] text-bone-dim">
          <span>期展索引</span>
          <span>{issues.length}</span>
        </p>
        <ul>
          {issues.map((entry) => (
            <li key={entry.id}>
              <button type="button" onClick={() => jump(entry.id)} className={ITEM}>
                {entry.title} · {entry.count} 件
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
