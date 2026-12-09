"use client";

import { useEffect, useState, useTransition } from "react";
import { toggleLikeAction } from "@/lib/social-actions";
import { NameHint } from "./NameHint";
import type { ActionState } from "./shared";

type LikeButtonProps = {
  itemId: string;
  likeCount: number;
  likedByMe: boolean;
  /** Null when this browser has not claimed a name yet. */
  visitorName: string | null;
};

const NEEDS_NAME = "先回首页给自己起个名字，才能点赞、评论和打标签";

export function LikeButton({ itemId, likeCount, likedByMe, visitorName }: LikeButtonProps) {
  const [liked, setLiked] = useState(likedByMe);
  const [count, setCount] = useState(likeCount);
  const [notice, setNotice] = useState<ActionState | null>(null);
  const [pending, startTransition] = useTransition();

  // A revalidation delivers the authoritative numbers; adopt them, but never mid-click.
  useEffect(() => {
    setLiked(likedByMe);
    setCount(likeCount);
  }, [likedByMe, likeCount]);

  function onClick() {
    // Ask for a name instead of calling an action we know will refuse.
    if (visitorName === null) {
      setNotice({ ok: false, message: NEEDS_NAME, needsName: true });
      return;
    }
    const nextLiked = !liked;
    const previous = { liked, count };
    setLiked(nextLiked);
    setCount(Math.max(0, count + (nextLiked ? 1 : -1)));
    setNotice(null);
    startTransition(async () => {
      try {
        const result = await toggleLikeAction(itemId);
        if (!result.ok) {
          setLiked(previous.liked);
          setCount(previous.count);
        }
        setNotice(result);
      } catch {
        // A dropped request must read as a retry, not as a silent state flip.
        setLiked(previous.liked);
        setCount(previous.count);
        setNotice({ ok: false, message: "网络断了，再点一次试试" });
      }
    });
  }

  const tone = liked
    ? "border-vermilion/60 text-vermilion"
    : "border-hair text-bone-dim hover:border-bone-dim hover:text-bone";

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onClick}
          disabled={pending}
          aria-pressed={liked}
          title={liked ? "取消赞" : "赞这张图"}
          className={`border px-3 py-1.5 font-mono-label text-[10px] transition disabled:opacity-60 ${tone}`}
        >
          <span aria-hidden>{liked ? "♥" : "♡"}</span> {liked ? "已赞" : "赞"}
          <span className="ml-2 tabular-nums">{count}</span>
        </button>
      </div>
      {notice?.needsName ? (
        <div className="mt-2">
          <NameHint message={notice.message} />
        </div>
      ) : null}
      {notice && !notice.ok && !notice.needsName ? (
        <p role="alert" className="mt-2 font-mono-label text-[10px] text-vermilion">
          {notice.message}
        </p>
      ) : null}
      {notice?.ok ? <p className="mt-2 font-mono-label text-[10px] text-bone-dim">{notice.message}</p> : null}
    </div>
  );
}
