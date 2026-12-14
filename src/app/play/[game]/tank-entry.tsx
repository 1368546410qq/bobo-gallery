"use client";

import dynamic from "next/dynamic";

export const TankEntry = dynamic(() => import("@/components/play/tank/TankPlayground"), {
  ssr: false, loading: () => <p role="status">正在准备对战场地…</p>,
});
