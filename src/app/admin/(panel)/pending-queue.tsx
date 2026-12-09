"use client";

import { useActionState, useEffect, useState } from "react";
import { approveItemsAction, rejectItemsAction } from "../../../lib/admin-actions";
import type { ItemKind } from "../../../lib/db/schema";
import { KIND_LABEL, adminMediaUrl, formatBytes, formatTime } from "../_lib/format";

export type PendingItemView = {
  id: string;
  storageKey: string;
  thumbFile: string;
  originalName: string;
  kind: ItemKind;
  bytes: number;
  createdAt: number;
  uploaderName: string | null;
};

type Result = { ok: boolean; message: string } | null;

const buttonClass =
  "w-full border border-bone/30 bg-bone px-4 py-2 text-sm font-medium text-ink transition hover:bg-bone-dim disabled:cursor-not-allowed disabled:opacity-40";

export function PendingQueue({ items }: { items: PendingItemView[] }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [approveState, approveAction, approving] = useActionState<Result, FormData>(
    approveItemsAction,
    null,
  );
  const [rejectState, rejectAction, rejecting] = useActionState<Result, FormData>(
    rejectItemsAction,
    null,
  );

  useEffect(() => {
    if (approveState?.ok || rejectState?.ok) {
      setSelected([]);
      setReason("");
    }
  }, [approveState, rejectState]);

  function toggle(id: string) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]));
  }

  function toggleAll() {
    setSelected((prev) => (prev.length === items.length ? [] : items.map((item) => item.id)));
  }

  if (items.length === 0) {
    return (
      <p className="border border-hair px-4 py-12 text-center text-sm text-bone-dim">
        现在没有待审的投稿。
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 text-xs text-bone-dim">
        <button
          type="button"
          onClick={toggleAll}
          className="border border-hair px-3 py-1 hover:text-bone"
        >
          {selected.length === items.length ? "取消全选" : "全选"}
        </button>
        <span>
          已选 {selected.length} / {items.length}
        </span>
      </div>

      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {items.map((item) => {
          const active = selected.includes(item.id);
          return (
            <li
              key={item.id}
              className={`border bg-ink-2 ${active ? "border-bone/50" : "border-hair"}`}
            >
              <button
                type="button"
                onClick={() => toggle(item.id)}
                aria-pressed={active}
                title="点击选中"
                className="block w-full"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={adminMediaUrl(item.storageKey, item.thumbFile)}
                  alt={item.originalName}
                  loading="lazy"
                  className="aspect-square w-full bg-ink object-contain"
                />
              </button>
              <div className="space-y-1 px-3 py-2">
                <p className="truncate text-sm text-bone" title={item.originalName}>
                  {item.originalName}
                </p>
                <p className="font-mono-label text-[11px] text-bone-dim">
                  {KIND_LABEL[item.kind]} · {formatBytes(item.bytes)} · {formatTime(item.createdAt)}
                </p>
                <p className="text-[11px] text-bone-dim">上传者：{item.uploaderName ?? "匿名"}</p>
              </div>
              <label className="flex items-center gap-2 border-t border-hair px-3 py-2 text-[11px] text-bone-dim">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={() => toggle(item.id)}
                  className="accent-bone"
                />
                选中
              </label>
            </li>
          );
        })}
      </ul>

      <div className="grid gap-4 border border-hair bg-ink-2 p-4 md:grid-cols-2">
        <form action={approveAction} className="space-y-3">
          {selected.map((id) => (
            <input key={id} type="hidden" name="itemId" value={id} />
          ))}
          <p className="text-sm text-bone">通过所选</p>
          <p className="text-xs text-bone-dim">通过后会立刻出现在公开墙上。</p>
          <button type="submit" disabled={selected.length === 0 || approving} className={buttonClass}>
            {approving ? "处理中…" : `通过 ${selected.length} 条`}
          </button>
          {approveState ? (
            <p className={approveState.ok ? "text-xs text-bone-dim" : "text-xs text-vermilion"}>
              {approveState.message}
            </p>
          ) : null}
        </form>

        <form action={rejectAction} className="space-y-3">
          {selected.map((id) => (
            <input key={id} type="hidden" name="itemId" value={id} />
          ))}
          <p className="text-sm text-bone">驳回所选</p>
          <input
            name="reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={200}
            placeholder="驳回理由（必填，会记进审计日志）"
            className="w-full border border-hair bg-ink px-3 py-2 text-sm text-bone outline-none placeholder:text-bone-dim focus:border-bone-dim"
          />
          <button
            type="submit"
            disabled={selected.length === 0 || rejecting}
            className="w-full border border-vermilion/60 px-4 py-2 text-sm text-vermilion transition hover:bg-vermilion hover:text-bone disabled:cursor-not-allowed disabled:opacity-40"
          >
            {rejecting ? "处理中…" : `驳回 ${selected.length} 条`}
          </button>
          {rejectState ? (
            <p className={rejectState.ok ? "text-xs text-bone-dim" : "text-xs text-vermilion"}>
              {rejectState.message}
            </p>
          ) : null}
        </form>
      </div>
    </div>
  );
}
