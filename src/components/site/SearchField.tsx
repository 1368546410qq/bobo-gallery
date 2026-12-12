"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { wallHref, type WallParams } from "@/components/wall/format";
import { DEFAULT_WALL_VIEW } from "@/components/wall/modes/view";
import { useHomeWallView } from "@/components/wall/wall-context";

/**
 * Search sits inside the 40px rail: a hairline underline, never a box.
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
        placeholder="搜索"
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
        className="h-4 w-[86px] min-w-0 border-b border-hair bg-transparent px-0 py-0 font-mono-label text-[10px] tracking-[0.06em] text-bone placeholder:text-bone-dim/60 focus:border-bone-dim focus:outline-none sm:w-[132px]"
      />
      {q ? (
        <Link
          href={wallHref({ tag: current.tag, sort: current.sort, view })}
          className="shrink-0 font-mono-label text-[10px] leading-none text-bone-dim hover:text-bone"
          title="清除搜索"
        >
          ×
        </Link>
      ) : null}
    </form>
  );
}
