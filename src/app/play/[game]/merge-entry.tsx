"use client";

import dynamic from "next/dynamic";

export const MergeEntry = dynamic(() => import("@/components/play/merge/MergePlayground"), {
  ssr: false,
  loading: () => <p role="status" className="text-sm text-bone-dim">正在准备合成大波波…</p>,
});
