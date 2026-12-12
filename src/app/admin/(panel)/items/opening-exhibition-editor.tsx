"use client";

import { useEffect, useState, useTransition } from "react";
import { saveHomeCoversAction } from "@/lib/admin-actions";
import type { WallIndexItem } from "@/lib/query";
import { MAX_HOME_COVERS } from "@/lib/wall-order";

type Choice = Pick<WallIndexItem, "id" | "thumb" | "name">;
const buttonStyle = "border border-hair px-3 py-2 text-xs text-bone-dim hover:text-bone disabled:opacity-40";

export function OpeningExhibitionEditor({ initial }: { initial: Choice[] }) {
  const initialKey = initial.map(({ id }) => id).join(",");
  const [draft, setDraft] = useState<{ base: string; choices: Choice[] } | null>(null);
  const choices = draft?.base === initialKey ? draft.choices : initial;
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<{ query: string; items: Choice[]; failed?: boolean } | null>(null);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [saving, startTransition] = useTransition();
  const query = search.trim();

  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    const delay = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/items/index?${new URLSearchParams({ q: query })}`, { signal: controller.signal });
        if (!response.ok) throw new Error("Search failed");
        const data: { items: Choice[] } = await response.json();
        if (!controller.signal.aborted) setResults({ query, items: data.items });
      } catch {
        if (!controller.signal.aborted) setResults({ query, items: [], failed: true });
      }
    }, 200);
    return () => {
      window.clearTimeout(delay);
      controller.abort();
    };
  }, [query]);

  function update(next: Choice[]) {
    setResult(null);
    setDraft({ base: initialKey, choices: next });
  }

  function move(index: number, direction: -1 | 1) {
    const next = [...choices];
    const other = index + direction;
    [next[index], next[other]] = [next[other]!, next[index]!];
    update(next);
  }

  const matches = results?.query === query
    ? results.items.filter((item) => !choices.some(({ id }) => id === item.id)).slice(0, 12)
    : [];
  const changed = choices.length !== initial.length || choices.some(({ id }, index) => initial[index]?.id !== id);

  return (
    <section aria-labelledby="opening-editor-heading" className="space-y-4 border border-hair p-4">
      <h2 id="opening-editor-heading" className="font-serif-cn text-xl text-bone">开幕展</h2>
      <p className="text-sm text-bone-dim">按列表顺序在首页展出，最多 6 件。清空并保存可关闭开幕展。</p>
      {choices.length ? (
        <ol className="space-y-2">
          {choices.map((item, index) => (
            <li key={item.id} className="flex flex-wrap items-center gap-2 text-sm">
              <img src={item.thumb} alt="" width={48} height={36} className="h-9 w-12 object-cover" />
              <span className="min-w-0 flex-1 break-words">{index + 1}. {item.name}</span>
              <button type="button" className={buttonStyle} aria-label={`上移 ${item.name}`} disabled={saving || index === 0} onClick={() => move(index, -1)}>上移</button>
              <button type="button" className={buttonStyle} aria-label={`下移 ${item.name}`} disabled={saving || index === choices.length - 1} onClick={() => move(index, 1)}>下移</button>
              <button type="button" className={buttonStyle} aria-label={`移除 ${item.name}`} disabled={saving} onClick={() => update(choices.filter(({ id }) => id !== item.id))}>移除</button>
            </li>
          ))}
        </ol>
      ) : <p className="text-sm text-bone-dim">暂无开幕展作品</p>}
      <label className="block space-y-1 text-sm text-bone-dim">
        <span>搜索已上架作品</span>
        <input type="search" value={search} maxLength={120} onChange={(event) => setSearch(event.target.value)}
          className="block w-full max-w-sm border border-hair bg-ink px-3 py-2 text-bone" />
      </label>
      {query ? (
        <div aria-live="polite">
          {matches.length ? (
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {matches.map((item) => (
                <li key={item.id}>
                  <button type="button" className={`${buttonStyle} flex w-full items-center gap-2 text-left`}
                    aria-label={`添加 ${item.name}`} disabled={saving || choices.length >= MAX_HOME_COVERS}
                    onClick={() => update([...choices, item])}>
                    <img src={item.thumb} alt="" width={40} height={32} loading="lazy" className="h-8 w-10 object-cover" />
                    <span className="truncate">{item.name}</span><span className="ms-auto" aria-hidden>+</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="text-xs text-bone-dim">{results?.query !== query ? "正在搜索…" : results.failed ? "搜索失败，请重试" : "没有可添加的作品"}</p>}
        </div>
      ) : null}
      <div className="flex items-center gap-3">
        <button type="button" className={buttonStyle} disabled={saving || !changed} onClick={() => {
          setResult(null);
          startTransition(async () => {
            try { setResult(await saveHomeCoversAction(choices.map(({ id }) => id))); }
            catch { setResult({ ok: false, message: "保存失败，请重试" }); }
          });
        }}>{saving ? "保存中…" : "保存开幕展"}</button>
        <span className={result?.ok ? "text-sm text-bone-dim" : "text-sm text-vermilion"} role="status">{result?.message}</span>
      </div>
    </section>
  );
}
