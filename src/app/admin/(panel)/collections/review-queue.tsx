"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  approveCollectionAction,
  rejectCollectionAction,
} from "../../../../lib/collection-visitor-actions";
import { formatTime } from "../../_lib/format";

export type ReviewRow = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  createdAt: number;
  ownerName: string;
  itemCount: number;
};

type Result = { ok: boolean; message: string };

const approveClass =
  "border border-bone/30 bg-bone px-3 py-1 text-[11px] font-medium text-ink transition hover:bg-bone-dim disabled:cursor-not-allowed disabled:opacity-40";
const rejectClass =
  "border border-vermilion/60 px-3 py-1 text-[11px] text-vermilion transition hover:bg-vermilion hover:text-bone disabled:cursor-not-allowed disabled:opacity-40";
const inputClass =
  "w-full border border-hair bg-ink px-3 py-2 text-sm text-bone outline-none placeholder:text-bone-dim focus:border-bone-dim";

export function ReviewQueue({
  rows,
  count,
}: {
  rows: ReviewRow[];
  count: number;
}) {
  const router = useRouter();
  const [feedback, setFeedback] = useState<Record<string, Result>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  function settle(id: string, result: Result) {
    setFeedback((prev) => ({ ...prev, [id]: result }));
  }

  async function approve(id: string) {
    setBusy(id);
    try {
      const state = await approveCollectionAction(id);
      settle(id, state);
      if (state.ok) router.refresh();
    } finally {
      setBusy(null);
    }
  }

  async function reject(id: string) {
    const reason = (reasons[id] ?? "").trim();
    if (reason.length === 0) {
      settle(id, { ok: false, message: "驳回要写个理由" });
      return;
    }
    setBusy(id);
    try {
      const state = await rejectCollectionAction(id, reason);
      settle(id, state);
      if (state.ok) {
        setReasons((prev) => ({ ...prev, [id]: "" }));
        router.refresh();
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="space-y-3">
      <header className="flex flex-wrap items-baseline gap-3">
        <h2 className="font-serif-cn text-lg text-bone">待审合集</h2>
        <span className="font-mono-label text-xs text-bone-dim">共 {count} 个</span>
      </header>

      {rows.length === 0 ? (
        <p className="border border-hair px-4 py-10 text-center text-sm text-bone-dim">
          还没有访客提交合集。
        </p>
      ) : (
        <ul className="space-y-3">
          {rows.map((row) => {
            const state = feedback[row.id];
            const pending = busy === row.id;
            return (
              <li key={row.id} className="space-y-3 border border-hair bg-ink-2 p-4">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <p className="font-serif-cn text-base text-bone">{row.title}</p>
                  <span className="font-mono-label text-[11px] text-bone-dim">
                    /c/{row.slug}
                  </span>
                </div>
                <p className="font-mono-label text-[11px] text-bone-dim">
                  发起人：{row.ownerName} · {row.itemCount} 个条目 · 申请于 {formatTime(row.createdAt)}
                </p>
                <p className="text-sm text-bone-dim">
                  {row.description && row.description.length > 0 ? row.description : "（没有写描述）"}
                </p>

                <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-end">
                  <label className="block text-xs text-bone-dim">
                    驳回理由（必填）
                    <input
                      value={reasons[row.id] ?? ""}
                      onChange={(event) =>
                        setReasons((prev) => ({ ...prev, [row.id]: event.target.value }))
                      }
                      maxLength={200}
                      placeholder="写清楚为什么不过，访客能看到"
                      className={`${inputClass} mt-1`}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void approve(row.id)}
                    disabled={pending}
                    className={approveClass}
                  >
                    {pending ? "处理中…" : "通过"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void reject(row.id)}
                    disabled={pending}
                    className={rejectClass}
                  >
                    {pending ? "处理中…" : "驳回"}
                  </button>
                </div>

                {state ? (
                  <p
                    role="status"
                    className={state.ok ? "text-xs text-bone-dim" : "text-xs text-vermilion"}
                  >
                    {state.message}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
