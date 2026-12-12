"use client";

import { usePathname } from "next/navigation";

export function FilmGrain() {
  const pathname = usePathname();
  if (/^\/play\/[^/]+/.test(pathname)) return null;
  return <span className="film-grain" aria-hidden="true" />;
}
