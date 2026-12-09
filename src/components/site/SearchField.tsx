import Link from "next/link";
import { wallHref, type WallParams } from "@/components/wall/format";

/**
 * Search sits inside the existing 40px rail: a hairline underline, never a box.
 * A plain GET form needs no client JS and drops the term into the URL next to tag
 * and sort, which is exactly what the RSC reads back.
 */
export function SearchField({ current }: { current: WallParams }) {
  const q = current.q?.trim() ?? "";
  return (
    <form action="/" method="get" role="search" className="flex shrink-0 items-center gap-1.5">
      {current.tag ? <input type="hidden" name="tag" value={current.tag} /> : null}
      {current.sort === "likes" ? <input type="hidden" name="sort" value="likes" /> : null}
      <input
        type="search"
        name="q"
        defaultValue={q}
        placeholder="搜索"
        aria-label="搜索标本：标签、上传者或文件名"
        autoComplete="off"
        enterKeyHint="search"
        maxLength={40}
        className="h-4 w-[86px] min-w-0 border-b border-hair bg-transparent px-0 py-0 font-mono-label text-[10px] tracking-[0.06em] text-bone placeholder:text-bone-dim/60 focus:border-bone-dim focus:outline-none sm:w-[132px]"
      />
      {q ? (
        <Link
          href={wallHref({ tag: current.tag, sort: current.sort })}
          className="shrink-0 font-mono-label text-[10px] leading-none text-bone-dim hover:text-bone"
          title="清除搜索"
        >
          ×
        </Link>
      ) : null}
    </form>
  );
}
