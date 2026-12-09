"use client";

import { useState } from "react";
import {
  addCollectionItemAction,
  createCollectionAction,
  deleteCollectionAction,
  moveCollectionItemAction,
  removeCollectionItemAction,
  updateCollectionAction,
} from "../../../../lib/collection-actions";

export type ItemBrief = { id: string; label: string; thumbUrl: string };

export type CollectionView = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  coverItemId: string | null;
  coverThumbUrl: string | null;
  sortIndex: number;
  isPublished: boolean;
  members: ItemBrief[];
};

export type CollectionManagerProps = {
  collections: CollectionView[];
  approved: ItemBrief[];
};

const inputClass =
  "mt-1 w-full rounded-sm border border-hair bg-ink-2 px-3 py-2 text-sm text-bone outline-none placeholder:text-bone-dim focus:border-bone-dim";
const labelClass = "block text-xs text-bone-dim";
const rowButtonClass = "border border-hair px-2 py-1 text-[11px] text-bone-dim hover:text-bone";
const primaryClass =
  "border border-bone/30 bg-bone px-4 py-2 text-sm font-medium text-ink transition hover:bg-bone-dim";
const VISIBLE_CANDIDATES = 24;

export function CollectionManager({ collections, approved }: CollectionManagerProps) {
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h2 className="font-serif-cn text-lg text-bone">新建合集</h2>
        <form action={createCollectionAction} className="grid gap-3 border border-hair p-4 sm:grid-cols-2">
          <label className={labelClass}>
            标题
            <input name="title" required maxLength={80} className={inputClass} placeholder="例如：夏日限定" />
          </label>
          <label className={labelClass}>
            Slug（留空自动按标题生成）
            <input name="slug" maxLength={60} className={inputClass} placeholder="summer-picks" />
          </label>
          <label className={`${labelClass} sm:col-span-2`}>
            描述
            <textarea name="description" rows={2} maxLength={400} className={inputClass} />
          </label>
          <label className={labelClass}>
            排序值（小的排前面）
            <input name="sortIndex" type="number" defaultValue={0} className={inputClass} />
          </label>
          <label className="flex items-center gap-2 self-end pb-2 text-xs text-bone-dim">
            <input type="checkbox" name="isPublished" className="h-4 w-4" />
            创建后立即发布
          </label>
          <div className="sm:col-span-2">
            <button type="submit" className={primaryClass}>
              新建合集
            </button>
          </div>
        </form>
      </section>

      <section className="space-y-4">
        <h2 className="font-serif-cn text-lg text-bone">
          全部合集
          <span className="ml-2 font-mono-label text-xs text-bone-dim">{collections.length} 个</span>
        </h2>
        {collections.length === 0 ? (
          <p className="border border-hair px-4 py-12 text-center text-sm text-bone-dim">
            还没有合集。先在上面的表单里建一个。
          </p>
        ) : (
          <div className="space-y-6">
            {collections.map((collection) => (
              <CollectionCard key={collection.id} collection={collection} approved={approved} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function CollectionCard({
  collection,
  approved,
}: {
  collection: CollectionView;
  approved: ItemBrief[];
}) {
  const [query, setQuery] = useState("");
  const memberIds = new Set(collection.members.map((member) => member.id));
  const keyword = query.trim().toLowerCase();
  const candidates = approved.filter(
    (item) =>
      !memberIds.has(item.id) &&
      (keyword.length === 0 || item.label.toLowerCase().includes(keyword)),
  );
  const shown = candidates.slice(0, VISIBLE_CANDIDATES);

  return (
    <article className="border border-hair">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-hair px-4 py-3">
        {collection.coverThumbUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={collection.coverThumbUrl}
            alt={`${collection.title} 封面`}
            loading="lazy"
            className="h-12 w-12 bg-ink object-contain"
          />
        ) : (
          <span className="flex h-12 w-12 items-center justify-center border border-hair font-mono-label text-[10px] text-bone-dim">
            无封面
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate font-serif-cn text-base text-bone">{collection.title}</p>
          <p className="font-mono-label text-[11px] text-bone-dim">
            /c/{collection.slug} · 排序值 {collection.sortIndex} · {collection.members.length} 件
          </p>
        </div>
        <span
          className={`ml-auto border px-2 py-0.5 text-[11px] ${
            collection.isPublished ? "border-bone/40 text-bone" : "border-vermilion/40 text-vermilion"
          }`}
        >
          {collection.isPublished ? "已发布" : "未发布"}
        </span>
      </header>

      <div className="grid gap-4 border-b border-hair p-4 lg:grid-cols-2">
        <form action={updateCollectionAction} className="grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="collectionId" value={collection.id} />
          <label className={labelClass}>
            标题
            <input
              name="title"
              required
              maxLength={80}
              defaultValue={collection.title}
              className={inputClass}
            />
          </label>
          <label className={labelClass}>
            Slug
            <input
              name="slug"
              maxLength={60}
              defaultValue={collection.slug}
              className={inputClass}
            />
          </label>
          <label className={`${labelClass} sm:col-span-2`}>
            描述
            <textarea
              name="description"
              rows={2}
              maxLength={400}
              defaultValue={collection.description ?? ""}
              className={inputClass}
            />
          </label>
          <label className={labelClass}>
            排序值
            <input
              name="sortIndex"
              type="number"
              defaultValue={collection.sortIndex}
              className={inputClass}
            />
          </label>
          <label className={labelClass}>
            封面（限已通过藏品）
            <select name="coverItemId" defaultValue={collection.coverItemId ?? ""} className={inputClass}>
              <option value="">不设封面</option>
              {approved.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-xs text-bone-dim">
            <input type="checkbox" name="isPublished" defaultChecked={collection.isPublished} className="h-4 w-4" />
            已发布
          </label>
          <div className="flex items-end justify-end gap-2">
            <button type="submit" className={primaryClass}>
              保存
            </button>
          </div>
        </form>

        <div className="space-y-3">
          <p className="font-mono-label text-[11px] uppercase tracking-widest text-bone-dim">合集成员</p>
          {collection.members.length === 0 ? (
            <p className="border border-hair px-3 py-6 text-center text-xs text-bone-dim">
              这个合集还空着，从下面的列表里加入藏品。
            </p>
          ) : (
            <ol className="divide-y divide-hair/60 border border-hair">
              {collection.members.map((member, index) => (
                <li key={member.id} className="flex items-center gap-3 px-3 py-2">
                  <span className="font-mono-label text-[11px] text-bone-dim">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={member.thumbUrl}
                    alt={member.label}
                    loading="lazy"
                    className="h-10 w-10 bg-ink object-contain"
                  />
                  <span className="min-w-0 flex-1 truncate text-xs text-bone" title={member.label}>
                    {member.label}
                  </span>
                  <form action={moveCollectionItemAction}>
                    <input type="hidden" name="collectionId" value={collection.id} />
                    <input type="hidden" name="itemId" value={member.id} />
                    <input type="hidden" name="direction" value="up" />
                    <button type="submit" className={rowButtonClass} disabled={index === 0}>
                      上移
                    </button>
                  </form>
                  <form action={moveCollectionItemAction}>
                    <input type="hidden" name="collectionId" value={collection.id} />
                    <input type="hidden" name="itemId" value={member.id} />
                    <input type="hidden" name="direction" value="down" />
                    <button
                      type="submit"
                      className={rowButtonClass}
                      disabled={index === collection.members.length - 1}
                    >
                      下移
                    </button>
                  </form>
                  <form action={removeCollectionItemAction}>
                    <input type="hidden" name="collectionId" value={collection.id} />
                    <input type="hidden" name="itemId" value={member.id} />
                    <button type="submit" className={rowButtonClass}>
                      移出
                    </button>
                  </form>
                </li>
              ))}
            </ol>
          )}

          <label className={labelClass}>
            搜索已通过藏品并加入
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="按标题或文件名筛选"
              className={inputClass}
            />
          </label>
          <div className="max-h-64 space-y-1 overflow-y-auto border border-hair p-2">
            {shown.length === 0 ? (
              <p className="px-2 py-4 text-center text-xs text-bone-dim">
                {keyword.length === 0 ? "已通过藏品都在这个合集里了。" : "没有匹配的藏品。"}
              </p>
            ) : (
              shown.map((item) => (
                <form key={item.id} action={addCollectionItemAction} className="flex items-center gap-2 px-1 py-1">
                  <input type="hidden" name="collectionId" value={collection.id} />
                  <input type="hidden" name="itemId" value={item.id} />
                  <span className="min-w-0 flex-1 truncate text-xs text-bone-dim" title={item.label}>
                    {item.label}
                  </span>
                  <button type="submit" className={rowButtonClass}>
                    加入
                  </button>
                </form>
              ))
            )}
          </div>
          {candidates.length > shown.length ? (
            <p className="font-mono-label text-[10px] text-bone-dim">
              还有 {candidates.length - shown.length} 件，继续输入缩小范围。
            </p>
          ) : null}
        </div>
      </div>

      <footer className="flex flex-wrap items-center justify-end gap-2 px-4 py-3">
        <form
          action={deleteCollectionAction}
          onSubmit={(event) => {
            const ok = window.confirm(
              `删除合集「${collection.title}」只会删掉编排，不会删掉藏品本身。确定吗？`,
            );
            if (!ok) event.preventDefault();
          }}
        >
          <input type="hidden" name="collectionId" value={collection.id} />
          <button
            type="submit"
            className="border border-vermilion/50 px-2 py-1 text-[11px] text-vermilion hover:bg-vermilion hover:text-bone"
          >
            删除合集
          </button>
        </form>
      </footer>
    </article>
  );
}