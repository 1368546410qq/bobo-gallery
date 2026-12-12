"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { adminRenameVisitorAction, deleteVisitorAction } from "../../../../lib/admin-actions";
import type { VisitorRow } from "../../../../lib/query";
import { formatTime } from "../../_lib/format";

type Result = { ok: boolean; message: string } | null;

const actionClass = "border border-hair px-2 py-1 text-xs text-bone-dim hover:text-bone";

export function VisitorTable({ rows }: { rows: VisitorRow[] }) {
  if (rows.length === 0) {
    return (
      <p className="border border-hair px-4 py-12 text-center text-sm text-bone-dim">
        还没有访客起过名字。
      </p>
    );
  }

  return (
    <div className="overflow-x-auto border border-hair">
      <table className="w-full min-w-[900px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-hair text-left font-mono-label text-[11px] uppercase tracking-widest text-bone-dim">
            <th className="px-3 py-2">名字</th>
            <th className="px-3 py-2">待审改名</th>
            <th className="px-3 py-2">加入时间（北京时间）</th>
            <th className="px-3 py-2">最近活动（北京时间）</th>
            <th className="px-3 py-2">上传</th>
            <th className="px-3 py-2">赞</th>
            <th className="px-3 py-2">评论</th>
            <th className="px-3 py-2">操作</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <VisitorRowEditor key={row.id} row={row} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One identity per row: the rename form owns its own action state, so each row reports its own result. */
function VisitorRowEditor({ row }: { row: VisitorRow }) {
  const router = useRouter();
  const [draft, setDraft] = useState(row.name);
  const [renameState, renameAction, renaming] = useActionState<Result, FormData>(
    adminRenameVisitorAction,
    null,
  );
  const [deleteState, setDeleteState] = useState<Result>(null);
  const [removing, setRemoving] = useState(false);

  // A saved rename comes back from the server, and the input follows it.
  useEffect(() => {
    setDraft(row.name);
  }, [row.name]);

  useEffect(() => {
    if (renameState?.ok) router.refresh();
  }, [renameState, router]);

  const changed = draft.trim() !== row.name;

  async function remove() {
    const ok = window.confirm(
      `删除「${row.name}」会连带删掉他的 ${row.likes} 个赞、${row.comments} 条评论和游戏成绩，且不可撤销。确定吗？`,
    );
    if (!ok) return;
    setRemoving(true);
    const state = await deleteVisitorAction(row.id);
    setDeleteState(state);
    setRemoving(false);
    if (state?.ok) router.refresh();
  }

  return (
    <tr className="border-b border-hair/60 align-top">
      <td className="px-3 py-2">
        <form action={renameAction} className="flex items-center gap-1">
          <input type="hidden" name="visitorId" value={row.id} />
          <input
            name="name"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={24}
            aria-label={`改「${row.name}」的名字`}
            className="w-[130px] min-w-0 border-b border-transparent bg-transparent px-0 py-0.5 text-sm text-bone focus:border-bone-dim focus:outline-none"
          />
          <button
            type="submit"
            disabled={renaming || !changed}
            className={`${actionClass} disabled:opacity-40`}
          >
            {renaming ? "保存中…" : "保存"}
          </button>
        </form>
        <p className="font-mono-label text-[11px] text-bone-dim">{row.id}</p>
        {renameState ? (
          <p
            className={`mt-1 max-w-[200px] text-[11px] ${renameState.ok ? "text-bone-dim" : "text-vermilion"}`}
          >
            {renameState.message}
          </p>
        ) : null}
      </td>
      <td className="px-3 py-2 text-xs">
        {row.pendingName ? (
          <span className="text-bone">
            <span className="text-bone-dim">→ </span>
            {row.pendingName}
          </span>
        ) : (
          <span className="text-bone-dim">—</span>
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-2 font-mono-label text-[11px] text-bone-dim">
        {formatTime(row.createdAt)}
      </td>
      <td className="whitespace-nowrap px-3 py-2 font-mono-label text-[11px] text-bone-dim">
        {formatTime(row.lastSeenAt)}
      </td>
      <td className="px-3 py-2 font-mono-label text-[11px] text-bone-dim">{row.uploads}</td>
      <td className="px-3 py-2 font-mono-label text-[11px] text-bone-dim">{row.likes}</td>
      <td className="px-3 py-2 font-mono-label text-[11px] text-bone-dim">{row.comments}</td>
      <td className="whitespace-nowrap px-3 py-2">
        <Link href={`/admin/visitors/${row.id}/scores`} className={`${actionClass} mr-2 inline-block`}>游戏成绩</Link>
        <button
          type="button"
          onClick={() => void remove()}
          disabled={removing}
          className="border border-vermilion/50 px-2 py-1 text-xs text-vermilion hover:bg-vermilion hover:text-bone disabled:opacity-40"
        >
          {removing ? "删除中…" : "删除"}
        </button>
        {deleteState ? (
          <p
            className={`mt-1 max-w-[220px] whitespace-normal text-[11px] ${deleteState.ok ? "text-bone-dim" : "text-vermilion"}`}
          >
            {deleteState.message}
          </p>
        ) : null}
      </td>
    </tr>
  );
}
