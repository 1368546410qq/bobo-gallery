"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { wallHref, type WallParams } from "@/components/wall/format";
import { DEFAULT_WALL_VIEW } from "@/components/wall/modes/view";
import { useHomeWallView } from "@/components/wall/wall-context";

/**
 * A plain GET form needs no client JS to submit, but the native clear button of
 * <input type="search"> only empties the field — so clearing also navigates back
 * to the unfiltered wall instead of leaving stale results on screen.
 */
export function SearchField({ current }: { current: WallParams }) {
  const router = useRouter();
  const view = useHomeWallView() ?? current.view;
  const q = current.q?.trim() ?? "";

  return (
    <form action="/" method="get" role="search" className="flex shrink-0 items-center gap-1.5">
      {current.tag ? <input type="hidden" name="tag" value={current.tag} /> : null}
      {current.sort === "likes" ? <input type="hidden" name="sort" value="likes" /> : null}
      {view && view !== DEFAULT_WALL_VIEW ? <input type="hidden" name="view" value={view} /> : null}
      <input
        type="search"
        name="q"
        defaultValue={q}
        placeholder="搜名称、标签、上传者或文件名"
        aria-label="搜索标本：名称、标签、上传者或文件名"
        autoComplete="off"
        enterKeyHint="search"
        maxLength={40}
        onChange={(event) => {
          // Only act on the transition to empty while a search is active.
          if (q && event.target.value.trim().length === 0) {
            router.push(wallHref({ tag: current.tag, sort: current.sort, view }));
          }
        }}
        className="h-10 min-w-0 flex-1 border-b border-hair bg-transparent text-sm text-bone placeholder:text-bone-dim focus:border-bone-dim"
      />
      {q ? (
        <Link
          href={wallHref({ tag: current.tag, sort: current.sort, view })}
          className="px-2 py-1 text-lg text-bone-dim hover:text-bone"
          aria-label="清除搜索"
          title="清除搜索"
        >
          ×
        </Link>
      ) : null}
      <button type="submit" className="h-10 border border-hair px-3 text-sm hover:border-bone-dim">搜索</button>
    </form>
  );
}
