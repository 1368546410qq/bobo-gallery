"use client";

import { useEffect, useRef, type ReactNode } from "react";

export function HeaderPanel({ kind, label, trigger, children }: {
  kind: "browse" | "account";
  label: string;
  trigger: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const panel = ref.current!;
    function outside(event: Event) {
      if (panel.open && !panel.contains(event.target as Node)) panel.open = false;
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, []);

  return (
    <details ref={ref} className={`header-${kind}`} name="gallery-tools"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !event.currentTarget.open) return;
        event.preventDefault();
        event.currentTarget.open = false;
        event.currentTarget.querySelector("summary")?.focus();
      }}>
      <summary aria-label={label} title={label}>{trigger}</summary>
      <div className="header-panel" onClick={(event) => {
        if ((event.target as Element).closest("a") && ref.current) ref.current.open = false;
      }}>
        {children}
      </div>
    </details>
  );
}
