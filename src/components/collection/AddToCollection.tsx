"use client";

import { useActionState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { addItemToOwnCollectionAction } from "@/lib/collection-visitor-actions";
import { NameHint } from "@/components/item/NameHint";
import type { ActionState } from "@/components/item/shared";

export type CollectionChoice = { id: string; title: string; itemCount: number };

/**
 * The only collections a visitor can see here are the ones they own, so the block is
 * a row of buttons rather than a picker: there is nothing to search.
 */
export function AddToCollection({
  itemId,
  collections,
  visitorName,
}: {
  itemId: string;
  collections: CollectionChoice[];
  /** Null when this browser has not claimed a name yet. */
  visitorName: string | null;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(addItemToOwnCollectionAction, null);

  useEffect(() => {
    if (state?.ok) router.refresh();
  }, [state, router]);

  return (
    <div className="mt-4 min-w-0 border-t border-hair pt-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-mono-label text-[10px] text-bone-dim/70">收进合集</span>
        <span className="font-mono-label text-[10px] text-bone-dim/60">只列出你自己的合集</span>
      </div>

      {visitorName === null ? (
        <div className="mt-2">
          <NameHint message="先回首页给自己起个名字，才能把藏品收进合集" />
        </div>
      ) : collections.length === 0 ? (
        <p className="mt-2 font-mono-label text-[10px] leading-relaxed text-bone-dim">
          你还没有合集。
          <Link
            href="/me/collections"
            className="ml-1 border-b border-bone-dim/40 pb-px text-bone hover:border-bone"
          >
            新建一个合集 →
          </Link>
        </p>
      ) : (
        <form action={formAction} className="mt-2 flex flex-wrap items-center gap-2">
          <input type="hidden" name="itemId" value={itemId} />
          {collections.map((collection) => (
            <button
              key={collection.id}
              type="submit"
              name="collectionId"
              value={collection.id}
              disabled={pending}
              title={`把这张图收进「${collection.title}」`}
              className="border border-hair px-2 py-1.5 font-mono-label text-[10px] text-bone-dim hover:border-bone-dim hover:text-bone disabled:opacity-50"
            >
              {collection.title}
              <span className="ml-1.5 tabular-nums text-bone-dim/50">{collection.itemCount}</span>
            </button>
          ))}
          <Link
            href="/me/collections"
            className="font-mono-label text-[10px] text-bone-dim/70 hover:text-bone"
          >
            管理合集 →
          </Link>
        </form>
      )}

      {state?.needsName ? (
        <div className="mt-2">
          <NameHint message={state.message} />
        </div>
      ) : null}
      {state && !state.ok && !state.needsName ? (
        <p role="alert" className="mt-2 font-mono-label text-[10px] text-vermilion">
          {state.message}
        </p>
      ) : null}
      {state?.ok ? (
        <p role="status" className="mt-2 font-mono-label text-[10px] text-bone-dim">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}