"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addCommentAction, deleteCommentAction } from "@/lib/social-actions";
import { NameHint } from "./NameHint";
import type { ActionState, CommentView } from "./shared";

const COMMENT_MAX = 500;

type CommentThreadProps = {
  itemId: string;
  comments: CommentView[];
  visitorName: string | null;
  isAdmin: boolean;
};

export function CommentThread({ itemId, comments, visitorName, isAdmin }: CommentThreadProps) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(addCommentAction, null);
  const [body, setBody] = useState("");
  const [removal, setRemoval] = useState<ActionState | null>(null);
  const [removing, startRemoval] = useTransition();

  // The action revalidates this page; a refresh is what puts the new row in the list.
  useEffect(() => {
    if (state?.ok) {
      setBody("");
      router.refresh();
    }
  }, [state, router]);

  function remove(commentId: string) {
    setRemoval(null);
    startRemoval(async () => {
      try {
        const result = await deleteCommentAction(commentId);
        setRemoval(result);
        if (result.ok) router.refresh();
      } catch {
        setRemoval({ ok: false, message: "网络断了，删除没送到" });
      }
    });
  }

  return (
    <section id="comments" aria-labelledby="comments-heading" className="max-w-[780px]">
      <h2 id="comments-heading" className="flex items-baseline gap-3 font-serif text-[15px] tracking-[0.14em] text-bone">
        评论
        <span className="font-mono-label text-[10px] tracking-normal text-bone-dim">{comments.length} 条</span>
      </h2>

      <div className="mt-4 border-t border-hair">
        {comments.length === 0 ? (
          <p className="border-b border-hair py-4 font-mono-label text-[10px] text-bone-dim">
            还没有人说话，第一句留给你。
          </p>
        ) : (
          <ol>
            {comments.map((comment) => (
              <li key={comment.id} className="border-b border-hair py-3">
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <span className="font-serif text-[13px] text-bone">{comment.authorName}</span>
                  <span className="font-mono-label text-[10px] text-bone-dim/70">{comment.timeLabel}</span>
                  {isAdmin ? (
                    <button
                      type="button"
                      onClick={() => remove(comment.id)}
                      disabled={removing}
                      className="ml-auto font-mono-label text-[10px] text-bone-dim/70 hover:text-vermilion disabled:opacity-50"
                    >
                      删除
                    </button>
                  ) : null}
                </div>
                <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-bone-dim">
                  {comment.body}
                </p>
              </li>
            ))}
          </ol>
        )}
      </div>

      {removal && !removal.ok ? (
        <p role="alert" className="mt-2 font-mono-label text-[10px] text-vermilion">
          {removal.message}
        </p>
      ) : null}
      {removal?.ok ? <p className="mt-2 font-mono-label text-[10px] text-bone-dim">{removal.message}</p> : null}

      <form action={formAction} className="mt-5">
        <input type="hidden" name="itemId" value={itemId} />
        <textarea
          name="body"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          rows={3}
          maxLength={COMMENT_MAX}
          aria-label="写评论"
          placeholder={visitorName ? `以「${visitorName}」的身份说点什么` : "先起个名字，再开口"}
          className="w-full resize-y border border-hair bg-ink-2 px-3 py-2 text-[13px] leading-relaxed text-bone outline-none placeholder:text-bone-dim/60 focus:border-bone-dim"
        />
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 font-mono-label text-[10px] text-bone-dim">
          <button
            type="submit"
            disabled={pending}
            className="border border-hair px-3 py-1.5 text-bone hover:border-bone-dim disabled:opacity-50"
          >
            {pending ? "发送中…" : "发送"}
          </button>
          <span className="text-bone-dim/60">
            {body.length}/{COMMENT_MAX}
          </span>
          {state && !state.ok && !state.needsName ? (
            <span role="alert" className="text-vermilion">
              {state.message}
            </span>
          ) : null}
          {state?.ok ? <span>{state.message}</span> : null}
        </div>
        {state?.needsName ? (
          <div className="mt-2">
            <NameHint message={state.message} />
          </div>
        ) : null}
        <p className="mt-2 font-mono-label text-[10px] leading-relaxed text-bone-dim/60">
          评论发出即公开，一分钟最多发 3 条。
        </p>
      </form>
    </section>
  );
}
