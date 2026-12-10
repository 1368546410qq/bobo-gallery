"use client";

import { useActionState, useEffect, useState } from "react";
import { addCommentAction, addTagAction, toggleLikeAction, type ActionState } from "@/lib/social-actions";
import { StickerTags } from "@/components/wall/StickerTags";

type Social = {
  tags: { name: string; slug: string }[];
  comments: { id: string; body: string; createdAt: number; authorName: string }[];
  likeCount: number;
  likedByMe: boolean;
};

const INPUT =
  "h-6 w-full min-w-0 border-b border-hair bg-transparent px-0 text-[11px] text-bone placeholder:text-bone-dim/60 focus:border-bone-dim focus:outline-none";

/**
 * The plate's social surface, inline so nobody has to leave the exhibit to react.
 * Data is fetched per focused item; the wall payload stays lean.
 */
export function LivePanel({ itemId, seed }: { itemId: string; seed: Social }) {
  const [social, setSocial] = useState<Social>(seed);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSocial(seed);
  }, [seed]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/items/${itemId}/social`);
        if (!res.ok) return;
        const data = (await res.json()) as Social & { ok: boolean };
        if (!cancelled && data.ok) setSocial(data);
      } catch {
        // Keep the seed values; the panel stays usable without the fetch.
      }
    })();
    return () => { cancelled = true; };
  }, [itemId]);

  async function like() {
    setBusy(true);
    const before = social;
    setSocial((prev) => ({
      ...prev,
      likedByMe: !prev.likedByMe,
      likeCount: prev.likeCount + (prev.likedByMe ? -1 : 1),
    }));
    const state = await toggleLikeAction(itemId);
    if (!state.ok) setSocial(before);
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void like()}
          disabled={busy}
          aria-pressed={social.likedByMe}
          className={`stage-like${social.likedByMe ? " is-on" : ""}`}
        >
          <span aria-hidden>{social.likedByMe ? "♥" : "♡"}</span>
          <span>{social.likeCount}</span>
        </button>
        <span className="font-mono-label text-[10px] text-bone-dim">{social.comments.length} 条评论</span>
      </div>

      <StickerTags tags={social.tags} />
      <TagForm itemId={itemId} />
      <CommentForm itemId={itemId} />

      <ul className="flex flex-col gap-2">
        {social.comments.slice(0, 4).map((comment) => (
          <li key={comment.id} className="border-l border-hair pl-2">
            <p className="text-[12px] leading-snug text-bone/90">{comment.body}</p>
            <p className="font-mono-label text-[9px] text-bone-dim">{comment.authorName}</p>
          </li>
        ))}
        {social.comments.length === 0 ? (
          <li className="font-mono-label text-[10px] text-bone-dim">还没有人留言。</li>
        ) : null}
      </ul>
    </div>
  );
}

function TagForm({ itemId }: { itemId: string }) {
  const [state, action, pending] = useActionState<ActionState | null, FormData>(addTagAction, null);
  return (
    <form action={action} className="flex flex-col gap-1">
      <input type="hidden" name="itemId" value={itemId} />
      <input name="tag" maxLength={20} placeholder="贴个标签，回车即加" aria-label="贴标签" className={INPUT} />
      {state ? (
        <span className={`font-mono-label text-[9px] ${state.ok ? "text-bone-dim" : "text-vermilion"}`}>
          {state.message}
        </span>
      ) : null}
      {pending ? null : null}
    </form>
  );
}

function CommentForm({ itemId }: { itemId: string }) {
  const [state, action, pending] = useActionState<ActionState | null, FormData>(addCommentAction, null);
  return (
    <form action={action} className="flex flex-col gap-1">
      <input type="hidden" name="itemId" value={itemId} />
      <textarea
        name="body"
        rows={2}
        maxLength={200}
        placeholder="说一句就走？"
        aria-label="写评论"
        className="w-full resize-none border-b border-hair bg-transparent px-0 text-[12px] text-bone placeholder:text-bone-dim/60 focus:border-bone-dim focus:outline-none"
      />
      <button type="submit" disabled={pending} className="self-start font-mono-label text-[10px] text-bone-dim hover:text-bone disabled:opacity-40">
        {pending ? "发送中…" : "发送"}
      </button>
      {state ? (
        <span className={`font-mono-label text-[9px] ${state.ok ? "text-bone-dim" : "text-vermilion"}`}>
          {state.message}
        </span>
      ) : null}
    </form>
  );
}
