"use client";

import dynamic from "next/dynamic";

export const TestEntry = dynamic(() => import("@/components/play/TestPlayground"), {
  ssr: false,
  loading: () => <p role="status" className="text-sm text-bone-dim">正在开启测试台…</p>,
});
