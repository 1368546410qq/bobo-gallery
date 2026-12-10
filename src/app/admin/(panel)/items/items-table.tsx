"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { deleteItemAction, hideItemAction, restoreItemAction, saveItemTitlesAction } from "../../../../lib/admin-actions";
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

type SaveState = { ok: boolean; message: string } | null;

/** Rows whose draft title differs from what the server sent. */
function changedEntries(rows: AdminItemView[], drafts: Record<string, string>) {
  return rows
    .filter((row) => drafts[row.id] !== undefined && drafts[row.id] !== (row.title ?? ""))
    .map((row) => ({ id: row.id, title: (drafts[row.id] ?? "").trim() }));
}

export function ItemsTable({ rows, coverId }: { rows: AdminItemView[]; coverId: string | null }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(rows.map((row) => [row.id, row.title ?? ""])),
  );
  const router = useRouter();
  const [saveState, setSaveState] = useState<SaveState>(null);
  /** Which row is open in the preview overlay; null means closed. */
  const [preview, setPreview] = useState<AdminItemView | null>(null);
  const [previewFallback, setPreviewFallback] = useState(false);

  useEffect(() => {
    if (!preview) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPreview(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [preview]);
  const [saving, setSaving] = useState(false);

  function toggle(id: string) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((entry) => entry !== id) : [...prev, id]));
  }

  const allSelected = rows.length > 0 && selected.length === rows.length;
  // Paging swaps `rows` on the same client instance, so the draft map has to resync
  // or every row on page 2+ shows an empty input that claims to be a pending edit.
  const rowSignature = rows.map((row) => row.id).join(",");
  const signatureRef = useRef(rowSignature);
  useEffect(() => {
    if (signatureRef.current === rowSignature) return;
    signatureRef.current = rowSignature;
    setDrafts(Object.fromEntries(rows.map((row) => [row.id, row.title ?? ""])));
    setSelected([]);
    setSaveState(null);
  }, [rowSignature, rows]);

  const pending = changedEntries(rows, drafts);
  const [prefix, setPrefix] = useState("");
  const [start, setStart] = useState("1");

  /** Numbering only fills the draft inputs; nothing is written until 保存. */
  function applyNumbering() {
    const targets = selected.length > 0 ? selected : rows.map((row) => row.id);
    const label = prefix.trim() || "作品";
    const from = Number(start) > 0 ? Math.trunc(Number(start)) : 1;
    setDrafts((prev) => {
      const next = { ...prev };
      targets.forEach((id, offset) => {
        next[id] = `${label}-${String(from + offset).padStart(3, "0")}`;
      });
      return next;
    });
  }

  async function saveTitles() {
    if (pending.length === 0) return;
    setSaving(true);
    const state = await saveItemTitlesAction(pending);
    setSaveState(state);
    setSaving(false);
    // refresh() merges new server data without a navigation, so the scroll position survives.
    if (state?.ok) router.refresh();
  }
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
      <div className="sticky top-0 z-10 mb-2 flex flex-wrap items-center gap-2 border border-hair bg-ink px-3 py-2">
        <span className="font-mono-label text-[10px] text-bone">已改 {pending.length} 处</span>
        <span className="font-mono-label text-[10px] text-bone-dim">· 已选 {selected.length} 件</span>
        <button type="button" onClick={() => void saveTitles()} disabled={saving || pending.length === 0}
          className="border border-bone-dim/60 px-2 py-1 text-xs text-bone hover:bg-bone hover:text-ink disabled:opacity-40">
          {saving ? "保存中…" : `保存全部${pending.length > 0 ? `（${pending.length}）` : ""}`}
        </button>
        <button type="button" onClick={() => setDrafts(Object.fromEntries(rows.map((row) => [row.id, row.title ?? ""])))}
          disabled={pending.length === 0}
          className="px-1 text-xs text-bone-dim hover:text-bone disabled:opacity-40">放弃修改</button>
        <span aria-hidden className="mx-1 h-3 w-px bg-hair" />
        <input value={prefix} onChange={(event) => setPrefix(event.target.value)} maxLength={40}
          placeholder="前缀（留空=作品）" aria-label="编号前缀"
          className="h-6 w-[130px] min-w-0 border-b border-hair bg-transparent px-0 text-xs text-bone placeholder:text-bone-dim/70 focus:border-bone-dim focus:outline-none" />
        <input value={start} onChange={(event) => setStart(event.target.value)} type="number" min={1} aria-label="起始序号"
          className="h-6 w-[58px] border-b border-hair bg-transparent px-0 text-xs text-bone focus:border-bone-dim focus:outline-none" />
        <button type="button" onClick={applyNumbering}
          className="border border-hair px-2 py-1 text-xs text-bone-dim hover:text-bone">一键编号</button>
        {saveState ? (
          <span className={`text-xs ${saveState.ok ? "text-bone-dim" : "text-vermilion"}`}>{saveState.message}</span>
        ) : null}
      </div>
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
                <button
                  type="button"
                  onClick={() => {
                    setPreviewFallback(false);
                    setPreview(row);
                  }}
                  aria-label={`预览 ${row.originalName}`}
                  title="预览"
                  className="block cursor-zoom-in border border-transparent hover:border-bone-dim focus-visible:border-bone-dim focus-visible:outline-none"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={adminMediaUrl(row.storageKey, row.thumbFile)}
                    alt={row.originalName}
                    loading="lazy"
                    className="h-14 w-14 bg-ink object-contain"
                  />
                </button>
              </td>
              <td className="max-w-[240px] px-3 py-2">
                <input
                  value={drafts[row.id] ?? ""}
                  onChange={(event) => setDrafts((prev) => ({ ...prev, [row.id]: event.target.value }))}
                  placeholder={row.originalName}
                  maxLength={80}
                  aria-label={`标题 ${row.originalName}`}
                  className="w-full min-w-0 border-b border-transparent bg-transparent px-0 py-0.5 text-sm text-bone placeholder:text-bone-dim/70 focus:border-bone-dim focus:outline-none"
                />
                <p className="font-mono-label text-[11px] text-bone-dim">
                  {KIND_LABEL[row.kind]} · {row.id} ·
                  <Link href={`/admin/items/${row.id}`} className="ml-1 hover:text-bone">
                    标签编辑
                  </Link>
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

      {preview ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`预览 ${preview.originalName}`}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-ink/95 p-6 backdrop-blur-[2px]"
          onClick={() => setPreview(null)}
        >
          {/* Admin media route: pending and hidden items never use the public one. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={adminMediaUrl(preview.storageKey, previewFallback ? "orig" : "preview.webp")}
            alt={preview.originalName}
            onClick={(event) => event.stopPropagation()}
            onError={() => setPreviewFallback(true)}
            className="max-h-[74vh] max-w-full bg-ink object-contain shadow-[0_0_0_1px_var(--color-hair)]"
          />
          <div
            onClick={(event) => event.stopPropagation()}
            className="flex max-w-3xl flex-wrap items-baseline justify-center gap-x-4 gap-y-1 font-mono-label text-[11px] text-bone-dim"
          >
            <span className="text-bone">{preview.title ?? preview.originalName}</span>
            <span>{formatBytes(preview.bytes)}</span>
            <span>{preview.id}</span>
            <a
              href={adminMediaUrl(preview.storageKey, "orig")}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-2 hover:text-bone"
            >
              打开原图
            </a>
            <Link href={`/admin/items/${preview.id}`} className="underline underline-offset-2 hover:text-bone">
              标签编辑
            </Link>
            <button
              type="button"
              onClick={() => setPreview(null)}
              className="border border-hair px-2 py-0.5 hover:text-bone"
            >
              关闭
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
