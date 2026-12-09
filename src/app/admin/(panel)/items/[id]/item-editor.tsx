"use client";

import Link from "next/link";
import { addItemTagAction, removeItemTagAction, updateItemTitleAction } from "../../../../../lib/tag-actions";

export type TagChip = { id: string; name: string; slug: string };

export type ItemEditorProps = {
  itemId: string;
  originalName: string;
  title: string | null;
  tags: TagChip[];
  suggestions: { id: string; name: string }[];
};

const inputClass =
  "mt-1 w-full rounded-sm border border-hair bg-ink-2 px-3 py-2 text-sm text-bone outline-none placeholder:text-bone-dim focus:border-bone-dim";
const labelClass = "block text-xs text-bone-dim";
const primaryClass =
  "border border-bone/30 bg-bone px-4 py-2 text-sm font-medium text-ink transition hover:bg-bone-dim";
const ghostClass = "border border-hair px-2 py-1 text-[11px] text-bone-dim hover:text-bone";

export function ItemEditor({ itemId, originalName, title, tags, suggestions }: ItemEditorProps) {
  const owned = new Set(tags.map((tag) => tag.name));
  const unused = suggestions.filter((tag) => !owned.has(tag.name));

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="space-y-3">
        <h2 className="font-serif-cn text-lg text-bone">标题</h2>
        <form action={updateItemTitleAction} className="space-y-2 border border-hair p-4">
          <input type="hidden" name="itemId" value={itemId} />
          <label className={labelClass}>
            藏品标题（留空回落到文件名）
            <input
              name="title"
              maxLength={120}
              defaultValue={title ?? ""}
              placeholder={originalName}
              className={inputClass}
            />
          </label>
          <button type="submit" className={primaryClass}>
            保存标题
          </button>
        </form>
      </section>

      <section className="space-y-3">
        <h2 className="font-serif-cn text-lg text-bone">
          标签
          <span className="ml-2 font-mono-label text-xs text-bone-dim">{tags.length} 个</span>
        </h2>
        <div className="space-y-3 border border-hair p-4">
          {tags.length === 0 ? (
            <p className="text-xs text-bone-dim">这件藏品还没有标签。</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {tags.map((tag) => (
                <li key={tag.id} className="flex items-center gap-1 border border-hair px-2 py-1 text-xs text-bone">
                  <Link href={`/?tag=${encodeURIComponent(tag.slug)}`} className="hover:underline">
                    #{tag.name}
                  </Link>
                  <form action={removeItemTagAction}>
                    <input type="hidden" name="itemId" value={itemId} />
                    <input type="hidden" name="tagId" value={tag.id} />
                    <button type="submit" className="ml-1 text-bone-dim hover:text-vermilion" title="移出这个标签">
                      ×
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}

          <form action={addItemTagAction} className="flex items-end gap-2">
            <input type="hidden" name="itemId" value={itemId} />
            <label className={`${labelClass} flex-1`}>
              新增标签（输入名字，自动生成 slug）
              <input name="tagName" required maxLength={24} className={inputClass} placeholder="测试" />
            </label>
            <button type="submit" className={primaryClass}>
              添加标签
            </button>
          </form>

          {unused.length > 0 ? (
            <div className="space-y-2 border-t border-hair pt-3">
              <p className="font-mono-label text-[10px] uppercase tracking-widest text-bone-dim">
                已有标签，一键加上
              </p>
              <ul className="flex flex-wrap gap-2">
                {unused.slice(0, 20).map((tag) => (
                  <li key={tag.id}>
                    <form action={addItemTagAction}>
                      <input type="hidden" name="itemId" value={itemId} />
                      <input type="hidden" name="tagName" value={tag.name} />
                      <button type="submit" className={ghostClass}>
                        + {tag.name}
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}