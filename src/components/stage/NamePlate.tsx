"use client";

import { LivePanel } from "./LivePanel";
import type { WallItem } from "@/lib/query";
import { formatBytes, formatDims, formatDate, kindName, specimenNo } from "@/components/wall/format";

export type NamePlateProps = {
  item: WallItem;
  index: number;
};

type Social = {
  tags: { name: string; slug: string }[];
  comments: { id: string; body: string; createdAt: number; authorName: string }[];
  likeCount: number;
  likedByMe: boolean;
};

/** The museum label: brushed-acrylic panel, then the visitor-facing surface under it. */
export function NamePlate({ item, index }: NamePlateProps) {
  const seed: Social = {
    tags: item.tagList,
    comments: [],
    likeCount: item.likeCount,
    likedByMe: item.likedByMe,
  };

  return (
    <aside aria-label="藏品铭牌" className="stage-plate">
      <div className="plate-card">
        <p className="font-mono-label text-[10px] tracking-[0.16em] text-bone-dim">
          {specimenNo(index + 1)} · {kindName(item.kind)}
        </p>
        <h1 className="mt-1 font-serif text-[22px] leading-tight tracking-[0.04em] text-bone">
          {item.title ?? item.originalName}
        </h1>
        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 font-mono-label text-[10px] text-bone-dim">
          <dt>尺寸</dt>
          <dd className="text-right text-bone/80">{formatDims(item.width, item.height)}</dd>
          <dt>体量</dt>
          <dd className="text-right text-bone/80">{formatBytes(item.bytes)}</dd>
          <dt>收录</dt>
          <dd className="text-right text-bone/80">{formatDate(item.createdAt)}</dd>
          <dt>上传者</dt>
          <dd className="text-right text-bone/80">{item.uploaderName ?? "匿名"}</dd>
        </dl>
        <p className="mt-3 break-all font-mono-label text-[9px] text-bone-dim/70">{item.id}</p>
      </div>

      <div className="plate-card mt-3">
        <LivePanel itemId={item.id} seed={seed} />
      </div>
    </aside>
  );
}
