"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { claimNameAction, type ActionState } from "@/lib/social-actions";

const DISMISS_KEY = "bobo:name-gate:dismissed";

const QUIET = "font-mono-label text-[10px]";

/**
 * First visit: a quiet card in one corner, never a full-screen modal — the wall stays
 * readable behind it. "先随便看看" is remembered for this browser session only, and
 * leaves a small 起名 tab behind so the offer is never lost.
 */
export function NameGate({ startOpen = false }: { startOpen?: boolean }) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(claimNameAction, null);

  useEffect(() => {
    try {
      setDismissed(!startOpen && window.sessionStorage.getItem(DISMISS_KEY) === "1");
    } catch {
      setDismissed(false);
    }
    setReady(true);
  }, [startOpen]);

  useEffect(() => {
    if (state?.ok) router.refresh();
  }, [state, router]);

  const dismiss = () => {
    try {
      window.sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Session storage can be unavailable; dismissing still holds for this page view.
    }
    setDismissed(true);
  };

  // Rendered only after mount so a dismissed visitor never sees the card flash.
  if (!ready) return null;

  if (dismissed) {
    return (
      <button
        type="button"
        onClick={() => setDismissed(false)}
        className={QUIET + " fixed bottom-3 right-3 z-[60] border border-hair bg-ink-2 px-2 py-1 tracking-[0.08em] text-bone-dim hover:border-bone-dim hover:text-bone"}
        title="给自己起个名字"
      >
        起名
      </button>
    );
  }

  return (
    <aside
      aria-label="给自己起个名字"
      className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-[22rem] border border-hair bg-ink-2/98 p-3 shadow-[0_10px_36px_rgba(0,0,0,0.6)] sm:inset-x-auto sm:right-4 sm:mx-0"
    >
      <p className="font-serif text-[12px] leading-relaxed text-bone">
        给自己起个名字，之后点赞、评论、打标签都记在这个名字下。
      </p>
      <form action={formAction} className="mt-2 flex items-center gap-2">
        <input
          name="name"
          maxLength={24}
          required
          autoComplete="off"
          placeholder="你的名字"
          aria-label="你的名字"
          className="h-5 min-w-0 flex-1 border-b border-hair bg-transparent px-0 py-0 font-mono-label text-[11px] text-bone placeholder:text-bone-dim/60 focus:border-bone-dim focus:outline-none"
        />
        <button type="submit" disabled={pending} className="bar-cta disabled:opacity-50">
          {pending ? "提交中…" : "用这个名字"}
        </button>
      </form>
      <div className="mt-2 flex items-baseline justify-between gap-3">
        <button type="button" onClick={dismiss} className={QUIET + " text-bone-dim hover:text-bone"}>
          先随便看看
        </button>
        {state ? (
          <span className={QUIET + " " + (state.ok ? "text-bone-dim" : "text-vermilion")}>{state.message}</span>
        ) : null}
      </div>
    </aside>
  );
}
