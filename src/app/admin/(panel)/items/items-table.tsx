"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { bulkRenameAction, deleteItemAction, hideItemAction, restoreItemAction } from "../../../../lib/admin-actions";
import type { ItemKind, ItemStatus } from "../../../../lib/db/schema";
import { setCoverAction } from "../../../../lib/social-actions";
import { KIND_LABEL, STATUS_LABEL, adminMediaUrl, formatBytes, formatTime } from "../../_lib/format";

export type AdminItemView = {
  id: string;
  storageKey: string;
  thumbFile: string;
  originalName: string;
  title: string | null;
  kind: ItemKind;
  status: ItemStatus;
  bytes: number;
  createdAt: number;
  uploaderName: string | null;
  approvedBy: string | null;
  rejectedReason: string | null;
  deletedAt: number | null;
};

const actionClass = "border border-hair px-2 py-1 text-xs text-bone-dim hover:text-bone";

type CoverResult = { itemId: string; ok: boolean; message: string };

type RenameState = { ok: boolean; message: string } | null;

export function ItemsTable({ rows, coverId }: { rows: AdminItemView[]; coverId: string | null }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [renameState, renameAction, renaming] = useActionState<RenameState, FormData>(bulkRenameAction, null);

  function toggle(id: string) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((entry) => entry !== id) : [...prev, id]));
  }

  const allSelected = rows.length > 0 && selected.length === rows.length;
  /** The saved cover comes from the server on load; a pick here wins locally until reload. */
  const [cover, setCover] = useState<string | null>(coverId);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [coverResult, setCoverResult] = useState<CoverResult | null>(null);

  async function pickCover(itemId: string) {
    setBusyId(itemId);
    const state = await setCoverAction(itemId);
    setCoverResult({ itemId, ok: state.ok, message: state.message });
    if (state.ok) setCover(itemId);
    setBusyId(null);
  }

  if (rows.length === 0) {
    return (
      <p className="border border-hair px-4 py-12 text-center text-sm text-bone-dim">
        这个筛选下没有条目。
      </p>
    );
  }

  return (
    <>
      <form action={renameAction} className="mb-2 flex flex-wrap items-center gap-2 border border-hair px-3 py-2">
        {selected.map((id) => <input key={id} type="hidden" name="itemId" value={id} />)}
        <span className="font-mono-label text-[10px] text-bone-dim">已选 {selected.length} 件</span>
        <input name="prefix" maxLength={40} placeholder="前缀（留空则用「作品」）" aria-label="命名前缀"
          className="h-6 w-[150px] min-w-0 border-b border-hair bg-transparent px-0 text-xs text-bone placeholder:text-bone-dim/70 focus:border-bone-dim focus:outline-none" />
        <input name="start" type="number" min={1} defaultValue={1} aria-label="起始序号"
          className="h-6 w-[64px] border-b border-hair bg-transparent px-0 text-xs text-bone focus:border-bone-dim focus:outline-none" />
        <button type="submit" disabled={renaming || selected.length === 0}
          className="border border-hair px-2 py-1 text-xs text-bone-dim hover:text-bone disabled:opacity-40">
          {renaming ? "改名中…" : "批量改名"}
        </button>
        <button type="button" onClick={() => setSelected([])} disabled={selected.length === 0}
          className="px-1 text-xs text-bone-dim hover:text-bone disabled:opacity-40">清空</button>
        {renameState ? (
          <span className={`text-xs ${renameState.ok ? "text-bone-dim" : "text-vermilion"}`}>{renameState.message}</span>
        ) : null}
      </form>
      <div className="overflow-x-auto border border-hair">
      <table className="w-full min-w-[900px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-hair text-left font-mono-label text-[11px] uppercase tracking-widest text-bone-dim">
            <th className="w-8 px-2 py-2">
              <input
                type="checkbox"
                aria-label={allSelected ? "取消全选" : "全选"}
                checked={allSelected}
                onChange={() => setSelected(allSelected ? [] : rows.map((row) => row.id))}
              />
            </th>
            <th className="px-3 py-2">预览</th>
            <th className="px-3 py-2">文件</th>
            <th className="px-3 py-2">状态</th>
            <th className="px-3 py-2">体量</th>
            <th className="px-3 py-2">上传者</th>
            <th className="px-3 py-2">时间</th>
            <th className="px-3 py-2">操作</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-hair/60 align-top">
              <td className="px-2 py-2 align-middle">
                <input
                  type="checkbox"
                  aria-label={`选中 ${row.originalName}`}
                  checked={selected.includes(row.id)}
                  onChange={() => toggle(row.id)}
                />
              </td>
              <td className="px-3 py-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={adminMediaUrl(row.storageKey, row.thumbFile)}
                  alt={row.originalName}
                  loading="lazy"
                  className="h-14 w-14 bg-ink object-contain"
                />
              </td>
              <td className="max-w-[240px] px-3 py-2">
                <Link
                  href={`/admin/items/${row.id}`}
                  className="block truncate text-bone hover:underline"
                  title={row.originalName}
                >
                  {row.title ?? row.originalName}
                </Link>
                <p className="font-mono-label text-[11px] text-bone-dim">
                  {KIND_LABEL[row.kind]} · {row.id}
                </p>
                {row.id === cover ? (
                  <p className="font-mono-label text-[11px] uppercase tracking-widest text-bone">
                    当前封面
                  </p>
                ) : null}
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-xs">
                <span className={row.deletedAt ? "text-vermilion" : "text-bone"}>
                  {row.deletedAt ? "已删除" : STATUS_LABEL[row.status]}
                </span>
                {row.rejectedReason ? (
                  <p className="mt-1 max-w-[180px] text-[11px] text-bone-dim">
                    理由：{row.rejectedReason}
                  </p>
                ) : null}
                {row.approvedBy ? (
                  <p className="mt-1 text-[11px] text-bone-dim">by {row.approvedBy}</p>
                ) : null}
              </td>
              <td className="whitespace-nowrap px-3 py-2 font-mono-label text-[11px] text-bone-dim">
                {formatBytes(row.bytes)}
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-xs text-bone-dim">
                {row.uploaderName ?? "匿名"}
              </td>
              <td className="whitespace-nowrap px-3 py-2 font-mono-label text-[11px] text-bone-dim">
                {formatTime(row.createdAt)}
              </td>
              <td className="whitespace-nowrap px-3 py-2">
                <div className="flex flex-wrap items-center gap-1">
                  {row.status === "approved" && row.deletedAt === null ? (
                    <button
                      type="button"
                      onClick={() => void pickCover(row.id)}
                      disabled={busyId === row.id}
                      className={actionClass}
                    >
                      {busyId === row.id ? "设置中…" : "设为封面"}
                    </button>
                  ) : null}
                  <form action={hideItemAction}>
                    <input type="hidden" name="itemId" value={row.id} />
                    <button type="submit" className={actionClass}>
                      隐藏
                    </button>
                  </form>
                  {row.deletedAt === null ? (
                    <form action={restoreItemAction}>
                      <input type="hidden" name="itemId" value={row.id} />
                      <button type="submit" className={actionClass}>
                        恢复
                      </button>
                    </form>
                  ) : (
                    <span className="px-1 text-[11px] text-bone-dim" title="原图已从磁盘删除，无法恢复">
                      不可恢复
                    </span>
                  )}
                  <form
                    action={deleteItemAction}
                    onSubmit={(event) => {
                      const ok = window.confirm(
                        `删除「${row.originalName}」会同时删掉磁盘上的原图与派生图，且不可撤销。确定吗？`,
                      );
                      if (!ok) event.preventDefault();
                    }}
                  >
                    <input type="hidden" name="itemId" value={row.id} />
                    <button type="submit" className="border border-vermilion/50 px-2 py-1 text-xs text-vermilion hover:bg-vermilion hover:text-bone">
                      删除
                    </button>
                  </form>
                </div>
                {coverResult?.itemId === row.id ? (
                  <p
                    className={`mt-1 text-[11px] ${coverResult.ok ? "text-bone-dim" : "text-vermilion"}`}
                  >
                    {coverResult.message}
                  </p>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </>
  );
}
