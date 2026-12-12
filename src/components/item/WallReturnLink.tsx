"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

export function WallReturnLink({ children, className }: { children: ReactNode; className?: string }) {
  const [href, setHref] = useState("/");
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("bobo-detail-return");
      if (saved && (saved.startsWith("/?") || saved.startsWith("/#") || saved.startsWith("/c/") || saved === "/")) setHref(saved);
    } catch { /* Session storage can be unavailable. */ }
  }, []);
  return <Link href={href} className={className}>{children}</Link>;
}
