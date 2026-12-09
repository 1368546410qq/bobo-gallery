import type { ReactNode } from "react";

/** The single hairline rail above the wall: everything informational lives here. */
export function TopBar({ children }: { children: ReactNode }) {
  return (
    <header className="sticky top-0 z-40 border-b border-hair bg-ink/92 backdrop-blur-[2px]">
      <div className="no-bar bar-rail flex h-10 items-center gap-3 overflow-x-auto whitespace-nowrap px-3 sm:px-6">
        {children}
      </div>
    </header>
  );
}

export function BarSep() {
  return <span aria-hidden className="h-3 w-px shrink-0 bg-hair" />;
}
