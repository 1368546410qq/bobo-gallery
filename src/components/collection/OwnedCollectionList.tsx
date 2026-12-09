"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { deleteOwnCollectionAction, updateOwnCollectionAction } from "@/lib/collection-visitor-actions";
import type { ActionState } from "@/components/item/shared";

const TITLE_MAX = 40;
const DESC_MAX = 200;

const QUIET = "font-mono-label text-[10px]";
const ACTION =
  "border border-hair px-2 py-1 font-mono-label text-[10px] text-bone-dim hover:border-bone-dim hover:text-bone disabled:opacity-50";
const FIELD =
  "mt-1 block w-full border border-hair bg-ink-2 px-2 py-1.5 font-serif text-[12px] text-bone outline-none placeholder:text-bone-dim/60 focus:border-bone-dim";

/** Mirror of the server row, plus a date the server formatted once. */
export type OwnedCollectionView = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  isPublished: boolean;
  pendingReview: boolean;
  rejectedReason: string | null;
  itemCount: number;
  createdLabel: string;
};

/** Review state is three conditions, so it reads as one tag rather than a table column. */
function StatusTag({ collection }: { collection: OwnedCollectionView }) {
  if (collection.isPublished) {
    return (
      <span className="border border-bone-dim/50 px-1.5 py-px font-mono-label text-[9px] tracking-[0.08em] text-bone">
        已发布
      </span>
    );
  }
  if (collection.pendingReview) {
    return (
      <span className="border border-hair px-1.5 py-px font-mono-label text-[9px] tracking-[0.08em] text-bone-dim">
        待审
      </span>
    );
  }
  if (collection.rejectedReason) {
    return (
      <span className="border border-vermilion/50 px-1.5 py-px font-mono-label text-[9px] tracking-[0.08em] text-vermilion">
        被驳回
      </span>
    );
  }
  return (
    <span className="border border-hair px-1.5 py-px font-mono-label text-[9px] tracking-[0.08em] text-bone-dim/70">
      未发布
    </span>
  );
}

function EditForm({ collection, onDone }: { collection: OwnedCollectionView; onDone: () => void }) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(updateOwnCollectionAction, null);

  useEffect(() => {
    if (!state?.ok) return;
    router.refresh();
    onDone();
  }, [state, router, onDone]);

  return (
    <form action={formAction} className="mt-2 border-t border-hair/60 pt-2">
      <input type="hidden" name="collectionId" value={collection.id} />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="min-w-0 sm:w-[14rem]">
          <span className="font-mono-label text-[10px] text-bone-dim/70">标题 · 2–{TITLE_MAX} 字</span>
          <input name="title" defaultValue={collection.title} required minLength={2} maxLength={TITLE_MAX} className={FIELD} />
        </label>
        <label className="min-w-0 flex-1">
          <span className="font-mono-label text-[10px] text-bone-dim/70">描述 · 至多 {DESC_MAX} 字</span>
          <textarea name="description" defaultValue={collection.description ?? ""} rows={2} maxLength={DESC_MAX} className={FIELD + " resize-y"} />
        </label>
        <button type="submit" disabled={pending} className="shrink-0 border border-bone-dim px-3 py-1.5 font-serif text-[12px] text-bone hover:bg-bone hover:text-ink disabled:opacity-50">
          {pending ? "保存中…" : "保存"}
        </button>
        <button type="button" onClick={onDone} className={ACTION + " shrink-0"}>
          取消
        </button>
      </div>
      {state && !state.ok ? (
        <p role="alert" className="mt-2 font-mono-label text-[10px] text-vermilion">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

/**
 * Only the collections this browser owns are here at all: there is no route to
 * touch someone else's, so no row needs a permission check on screen.
 */
export function OwnedCollectionList({ collections }: { collections: OwnedCollectionView[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ id: string; message: string } | null>(null);
  const [removing, startRemoval] = useTransition();

  function remove(id: string) {
    setFailure(null);
    startRemoval(async () => {
      try {
        const result = await deleteOwnCollectionAction(id);
        if (!result.ok) {
          setFailure({ id, message: result.message });
          return;
        }
        setConfirming(null);
        router.refresh();
      } catch {
        setFailure({ id, message: "网络断了，没删掉，再试一次" });
      }
    });
  }

  if (collections.length === 0) {
    return (
      <p className="mt-6 border border-hair px-3 py-6 text-center font-mono-label text-[10px] leading-relaxed text-bone-dim">
        你还没有合集。上面填个标题，就能建第一个。
      </p>
    );
  }

  return (
    <ul className="mt-6 border-t border-hair">
      {collections.map((collection) => (
        <li key={collection.id} className="border-b border-hair py-3">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="font-serif text-[15px] tracking-[0.02em] text-bone">{collection.title}</span>
            <StatusTag collection={collection} />
            <span className={QUIET + " text-bone-dim/70 tabular-nums"}>
              {collection.itemCount} 件 · {collection.createdLabel}
            </span>
          </div>

          {collection.description ? (
            <p className="mt-1 max-w-[62ch] text-[11px] leading-relaxed text-bone-dim">{collection.description}</p>
          ) : null}
          {collection.rejectedReason ? (
            <p className="mt-1 font-mono-label text-[10px] leading-relaxed text-vermilion">
              驳回理由：{collection.rejectedReason}
            </p>
          ) : null}

          <div className="mt-2 flex flex-wrap items-center gap-2">
            {collection.isPublished ? (
              <Link href={`/c/${collection.slug}`} className={ACTION}>
                去合集页
              </Link>
            ) : (
              <span className={QUIET + " text-bone-dim/50"} title="管理员通过后才有公开页面">
                公开页面待审核
              </span>
            )}
            <button type="button" onClick={() => setEditing(editing === collection.id ? null : collection.id)} className={ACTION}>
              {editing === collection.id ? "收起编辑" : "编辑标题描述"}
            </button>
            {confirming === collection.id ? (
              <>
                <span className={QUIET + " text-bone-dim"}>删了就找不回来，确定？</span>
                <button type="button" onClick={() => remove(collection.id)} disabled={removing} className={ACTION + " border-vermilion/50 text-vermilion"}>
                  {removing ? "删除中…" : "确定删除"}
                </button>
                <button type="button" onClick={() => setConfirming(null)} className={ACTION}>
                  取消
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setConfirming(collection.id)} className={ACTION}>
                删除
              </button>
            )}
          </div>

          {failure && failure.id === collection.id ? (
            <p role="alert" className="mt-2 font-mono-label text-[10px] text-vermilion">
              {failure.message}
            </p>
          ) : null}

          {editing === collection.id ? (
            <EditForm collection={collection} onDone={() => setEditing(null)} />
          ) : null}
        </li>
      ))}
    </ul>
  );
}