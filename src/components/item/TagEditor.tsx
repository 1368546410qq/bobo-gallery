"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { addTagAction, removeTagAction } from "@/lib/social-actions";
import { NameHint } from "./NameHint";
import type { ActionState } from "./shared";

const TAG_MAX = 20;

type TagEditorProps = {
  itemId: string;
  tags: { name: string; slug: string }[];
  visitorName: string | null;
  isAdmin: boolean;
};

export function TagEditor({ itemId, tags, visitorName, isAdmin }: TagEditorProps) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(addTagAction, null);
  const [draft, setDraft] = useState("");
  const [removal, setRemoval] = useState<ActionState | null>(null);
  const [removing, startRemoval] = useTransition();

  useEffect(() => {
    if (state?.ok) {
      setDraft("");
      router.refresh();
    }
  }, [state, router]);

  function remove(slug: string) {
    setRemoval(null);
    startRemoval(async () => {
      try {
        const result = await removeTagAction(itemId, slug);
        setRemoval(result);
        if (result.ok) router.refresh();
      } catch {
        setRemoval({ ok: false, message: "网络断了，标签没删掉" });
      }
    });
  }

  return (
    <div className="mt-4 min-w-0">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-mono-label text-[10px] text-bone-dim/70">标签</span>
        {tags.length === 0 ? (
          <span className="font-mono-label text-[10px] text-bone-dim/60">还没有标签</span>
        ) : null}
        {tags.map((tag) => (
          <span key={tag.slug} className="inline-flex items-baseline gap-1">
            <Link
              href={`/?tag=${encodeURIComponent(tag.slug)}`}
              className="font-serif text-[12px] text-bone-dim hover:text-bone"
            >
              #{tag.name}
            </Link>
            {isAdmin ? (
              <button
                type="button"
                onClick={() => remove(tag.slug)}
                disabled={removing}
                aria-label={`移除标签 ${tag.name}`}
                title={`移除标签 ${tag.name}`}
                className="font-mono-label text-[10px] text-bone-dim/60 hover:text-vermilion disabled:opacity-50"
              >
                ×
              </button>
            ) : null}
          </span>
        ))}
      </div>

      <form action={formAction} className="mt-3">
        <input type="hidden" name="itemId" value={itemId} />
        <div className="flex flex-wrap items-center gap-2">
          <input
            name="tag"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={TAG_MAX}
            aria-label="加标签"
            placeholder={visitorName ? "加个标签，比如 插画" : "先起个名字才能加标签"}
            className="min-w-0 flex-1 border border-hair bg-ink-2 px-2 py-1.5 font-serif text-[12px] text-bone outline-none placeholder:text-bone-dim/60 focus:border-bone-dim"
          />
          <button
            type="submit"
            disabled={pending}
            className="border border-hair px-3 py-1.5 font-mono-label text-[10px] text-bone-dim hover:border-bone-dim hover:text-bone disabled:opacity-50"
          >
            {pending ? "加上…" : "加标签"}
          </button>
        </div>
        <p className="mt-2 font-mono-label text-[10px] leading-relaxed text-bone-dim/70">
          标签不需要审核：加上就挂在这张图下面，管理员可以随时移除。
        </p>
        {state && !state.ok && !state.needsName ? (
          <p role="alert" className="mt-1 font-mono-label text-[10px] text-vermilion">
            {state.message}
          </p>
        ) : null}
        {state?.needsName ? (
          <div className="mt-1">
            <NameHint message={state.message} />
          </div>
        ) : null}
        {state?.ok ? <p className="mt-1 font-mono-label text-[10px] text-bone-dim">{state.message}</p> : null}
        {removal && !removal.ok ? (
          <p role="alert" className="mt-1 font-mono-label text-[10px] text-vermilion">
            {removal.message}
          </p>
        ) : null}
        {removal?.ok ? <p className="mt-1 font-mono-label text-[10px] text-bone-dim">{removal.message}</p> : null}
      </form>
    </div>
  );
}
