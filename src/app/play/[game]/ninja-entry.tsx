"use client";

import dynamic from "next/dynamic";

export const NinjaEntry = dynamic(() => import("@/components/play/ninja/NinjaPlayground"), {
  ssr: false,
  loading: () => <p role="status" className="text-sm text-bone-dim">正在准备波波忍者…</p>,
});
