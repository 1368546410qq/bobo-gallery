"use client";

import { useState } from "react";

type Avatar = { id: string; name: string; thumb: string };

export default function AvatarPicker({ initialId, items }: { initialId: string | null; items: Avatar[] }) {
  const [id, setId] = useState(initialId);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [broken, setBroken] = useState<string[]>([]);
  const current = items.find((item) => item.id === id && !broken.includes(item.id));
  const term = query.trim().toLowerCase();
  const matches = items.filter((item) => item.name.toLowerCase().includes(term) || item.id.includes(term));
  function unavailable(itemId: string) {
    setBroken((ids) => ids.includes(itemId) ? ids : [...ids, itemId]);
  }

  return <fieldset className="min-w-0 space-y-3">
    <legend>馆员头像</legend>
    <input type="hidden" name="avatarItemId" value={current?.id ?? ""} />
    <div className="flex flex-wrap items-center gap-3">
      <span className="bobo-guide-avatar shrink-0 overflow-hidden" aria-hidden="true">
        {current
          ? <img src={current.thumb} alt="" className="size-full object-cover" onError={() => unavailable(current.id)} />
          : <><i /><i /></>}
      </span>
      <span role="status" className="min-w-24 flex-1 break-all text-bone-dim">
        {current?.name ?? (id ? "作品已不可用，已回退到默认头像" : "默认头像")}
      </span>
      {current && <button type="button" className="py-2 text-bone-dim hover:text-bone" onClick={() => setId(null)}>恢复默认</button>}
      <button type="button" aria-expanded={open} aria-controls="guide-avatars" disabled={!items.length}
        className="border border-hair px-3 py-2 hover:border-vermilion" onClick={() => setOpen(!open)}>
        {!items.length ? "暂无可选作品" : open ? "收起图库" : "从馆藏选图"}
      </button>
    </div>
    <div id="guide-avatars" hidden={!open}>
      {open && <>
        <input type="search" aria-label="搜索头像作品" placeholder="搜索已上架的作品名或 ID"
          className="w-full border border-hair bg-ink-2 px-3 py-2" value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} />
        {!matches.length && <p role="status" className="pt-3 text-bone-dim">没有匹配的作品。</p>}
        <div className="mt-2 grid max-h-64 grid-cols-3 gap-2 overflow-y-auto p-1 sm:grid-cols-6">
          {matches.map((item) => <button key={item.id} type="button" title={item.name}
            aria-pressed={item.id === current?.id} disabled={broken.includes(item.id)}
            onClick={() => setId(item.id)}
            className="min-w-0 border border-hair p-2 text-xs hover:border-bone aria-pressed:border-vermilion disabled:opacity-40">
            <img src={item.thumb} alt="" loading="lazy" className="mx-auto size-12 rounded-full object-cover"
              onError={() => unavailable(item.id)} />
            <span className="mt-1 block truncate">{item.name}</span>
          </button>)}
        </div>
      </>}
    </div>
  </fieldset>;
}
