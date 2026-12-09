"use client";

import { useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { createOwnCollectionAction } from "@/lib/collection-visitor-actions";
import { NameHint } from "@/components/item/NameHint";
import type { ActionState } from "@/components/item/shared";

const TITLE_MAX = 40;
const DESC_MAX = 200;

const FIELD =
  "mt-1 block w-full border border-hair bg-ink-2 px-2 py-1.5 font-serif text-[12px] text-bone outline-none placeholder:text-bone-dim/60 focus:border-bone-dim";
const LABEL = "font-mono-label text-[10px] text-bone-dim/70";

/**
 * A pitch, not a publish: the form says so up front, so a visitor never wonders why
 * their collection is missing from the wall.
 */
export function CreateCollectionForm() {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(createOwnCollectionAction, null);

  useEffect(() => {
    if (!state?.ok) return;
    // The list below is server-rendered; refreshing is what makes the new row appear.
    formRef.current?.reset();
    router.refresh();
  }, [state, router]);

  return (
    <section className="mt-5 border border-hair bg-ink-2/40 px-3 py-4 sm:px-4">
      <h2 className="font-serif text-[14px] tracking-[0.06em] text-bone">新建合集</h2>
      <p className="mt-1 max-w-[52ch] font-mono-label text-[10px] leading-relaxed text-bone-dim/70">
        合集是给一组标本起个名字。提交后管理员会过一眼，通过了才会出现在墙上。
      </p>

      <form ref={formRef} action={formAction} className="mt-3 flex flex-col items-stretch gap-3 sm:flex-row sm:items-end">
        <label className="min-w-0 sm:w-[14rem]">
          <span className={LABEL}>标题 · 2–{TITLE_MAX} 字</span>
          <input
            name="title"
            required
            minLength={2}
            maxLength={TITLE_MAX}
            autoComplete="off"
            placeholder="比如 夜班的窗口"
            className={FIELD}
          />
        </label>
        <label className="min-w-0 flex-1">
          <span className={LABEL}>描述 · 至多 {DESC_MAX} 字，可以不写</span>
          <textarea
            name="description"
            rows={2}
            maxLength={DESC_MAX}
            placeholder="一句话说清这个合集在收什么"
            className={FIELD + " resize-y"}
          />
        </label>
        <button
          type="submit"
          disabled={pending}
          className="shrink-0 border border-bone-dim px-4 py-1.5 font-serif text-[12px] tracking-[0.08em] text-bone transition hover:bg-bone hover:text-ink disabled:opacity-50"
        >
          {pending ? "提交中…" : "提交合集"}
        </button>
      </form>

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
    </section>
  );
}