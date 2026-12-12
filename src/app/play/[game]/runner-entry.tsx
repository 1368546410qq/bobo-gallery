"use client";

import dynamic from "next/dynamic";

export const RunnerEntry = dynamic(() => import("@/components/play/runner/RunnerPlayground"), {
  ssr: false,
  loading: () => <p role="status" className="text-sm text-bone-dim">正在准备波波酷跑…</p>,
});
