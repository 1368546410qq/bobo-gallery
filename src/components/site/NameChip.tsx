"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { requestRenameAction, type ActionState } from "@/lib/social-actions";

export type NameChipProps = { name: string; pendingName: string | null };

const QUIET = "text-sm tracking-[0.04em]";
const LINK = "border-b border-hair pb-px text-bone-dim hover:border-bone-dim hover:text-bone";
const INPUT =
  "h-10 min-w-0 flex-1 border-b border-hair bg-transparent text-sm text-bone focus:border-bone-dim";

/**
 * Show a pending rename in place of the submit control until it is reviewed.
 */
export function NameChip({ name, pendingName }: NameChipProps) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(requestRenameAction, null);

  useEffect(() => {
    if (!state?.ok) return;
    setEditing(false);
    router.refresh();
  }, [state, router]);

  if (pendingName) {
    return (
      <span className="flex flex-col items-start gap-3">
        <span className={QUIET + " text-bone-dim"} title="点赞、评论和标签都记在这个名字下">
          {name}
        </span>
        <Link href="/me/collections" className={QUIET + " " + LINK} title="建合集、把藏品收进合集">
          我的合集
        </Link>
        <span className={QUIET + " text-vermilion"} title="管理员通过后生效">
          待审改名 → {pendingName}
        </span>
      </span>
    );
  }

  if (!editing) {
    return (
      <span className="flex flex-col items-start gap-3">
        <span className={QUIET + " text-bone-dim"} title="点赞、评论和标签都记在这个名字下">
          {name}
        </span>
        <Link href="/me/collections" className={QUIET + " " + LINK} title="建合集、把藏品收进合集">
          我的合集
        </Link>
        <button type="button" onClick={() => setEditing(true)} className={QUIET + " " + LINK}>
          改名
        </button>
        {state && !state.ok ? <span className={QUIET + " text-vermilion"}>{state.message}</span> : null}
      </span>
    );
  }

  return (
    <form action={formAction} className="flex shrink-0 items-center gap-1.5">
      {/* Empty on purpose: a pre-filled old name turns typing into an accidental concatenation. */}
      <input name="name" defaultValue="" placeholder={name} maxLength={24} required aria-label="新名字" autoComplete="off" className={INPUT} autoFocus />
      <button type="submit" disabled={pending} className={QUIET + " text-bone-dim hover:text-bone disabled:opacity-50"}>
        {pending ? "提交中" : "提交"}
      </button>
      <button type="button" onClick={() => setEditing(false)} className={QUIET + " text-bone-dim hover:text-bone"}>
        取消
      </button>
      {state && !state.ok ? <span className={QUIET + " text-vermilion"}>{state.message}</span> : null}
    </form>
  );
}
