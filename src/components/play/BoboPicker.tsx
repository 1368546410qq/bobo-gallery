"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { PickerItem } from "@/lib/query";
import type { GameId, PickerConfig } from "@/lib/play/catalog";
import { decodeSet, DEFAULT_CROP, encodeSet, fitsPicker, selections, type PlaySet, type Selection } from "@/lib/play/share";
import { CropDialog } from "./CropDialog";
import { playButton, playField, playMeta } from "./PlayUI";

type Slot = number | string;
export type ChosenSet = { set: PlaySet; items: PickerItem[]; circular: boolean };
type Props = {
  game: GameId;
  config: PickerConfig;
  shareCode: string | null;
  tags: { slug: string; name: string }[];
  storageScope?: string;
  onChoose: (chosen: ChosenSet) => void;
};

const fresh = (id: string): Selection => ({ id, crop: { ...DEFAULT_CROP } });
const at = (set: PlaySet, slot: Slot) => typeof slot === "number" ? set.slots[slot] ?? null : set.extras[slot] ?? null;
const assign = (set: PlaySet, slot: Slot, item: Selection | null): PlaySet => {
  if (typeof slot === "number") {
    const slots = [...set.slots];
    while (slots.length <= slot) slots.push(null);
    slots[slot] = item;
    return { ...set, slots };
  }
  const extras = { ...set.extras };
  if (item) extras[slot] = item;
  else delete extras[slot];
  return { ...set, extras };
};

async function fetchItems(params: URLSearchParams, signal: AbortSignal): Promise<PickerItem[]> {
  params.set("view", "picker");
  const response = await fetch(`/api/items/index?${params}`, { signal });
  if (!response.ok) throw new Error("作品清单读取失败");
  const { items } = await response.json() as { items: PickerItem[] };
  return items;
}

export function BoboPicker({ game, config, shareCode, tags, storageScope = game, onChoose }: Props) {
  const [set, setSet] = useState<PlaySet>({ game, slots: [], extras: {} });
  const [all, setAll] = useState<PickerItem[] | null>(null);
  const [filtered, setFiltered] = useState<PickerItem[] | null>(null);
  const [retry, setRetry] = useState(0);
  const [filterRetry, setFilterRetry] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [filterError, setFilterError] = useState(false);
  const [notice, setNotice] = useState("");
  const [q, setQ] = useState("");
  const [tag, setTag] = useState("");
  const [target, setTarget] = useState<Slot | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const gridLabel = useId();
  const [cropSlot, setCropSlot] = useState<Slot | null>(null);
  const dragFrom = useRef<number | null>(null);
  const storageKey = `bobo:play:set:${storageScope}`;

  useEffect(() => {
    const controller = new AbortController();
    void fetchItems(new URLSearchParams(), controller.signal).then((items) => {
      if (controller.signal.aborted) return;
      const available = new Set(items.map(({ id }) => id));
      const shared = shareCode ? decodeSet(shareCode) : null;
      let saved: PlaySet | null = null;
      try { saved = decodeSet(localStorage.getItem(storageKey) ?? ""); } catch { /* storage is optional */ }
      const source = shared?.game === game ? shared : saved?.game === game ? saved : null;
      let next: PlaySet = { game, slots: [], extras: {} };
      const missing: string[] = [];
      const used = new Set<string>();
      const restore = (slot: Slot, item: Selection | null | undefined, label: string) => {
        if (!item || used.has(item.id)) return;
        if (!available.has(item.id)) { missing.push(label); return; }
        next = assign(next, slot, item);
        used.add(item.id);
      };
      source?.slots.slice(0, config.max).forEach((item, index) =>
        restore(index, item, config.labels?.[index] ?? `波波 ${index + 1}`));
      for (const { key, label } of config.extras ?? []) restore(key, source?.extras[key], label);
      const warning = shareCode && shared?.game !== game ? "分享码无效或属于其他游戏。" : "";
      setNotice([warning, missing.length ? `标本已下架，请重新选择：${missing.join("、")}。` : ""].filter(Boolean).join(" "));
      setSet(next);
      setAll(items);
      setLoadError(false);
    }).catch(() => { if (!controller.signal.aborted) setLoadError(true); });
    return () => controller.abort();
  }, [config, game, retry, shareCode, storageKey]);

  useEffect(() => {
    if (!all) return;
    try { localStorage.setItem(storageKey, encodeSet(set)); } catch { /* storage is optional */ }
  }, [all, set, storageKey]);

  const narrowed = Boolean(q.trim() || tag);
  useEffect(() => {
    setFiltered(null);
    setFilterError(false);
    if (!narrowed) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (tag) params.set("tag", tag);
      void fetchItems(params, controller.signal).then((items) => {
        if (!controller.signal.aborted) setFiltered(items);
      }).catch(() => { if (!controller.signal.aborted) setFilterError(true); });
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [narrowed, q, tag, filterRetry]);

  const byId = new Map(all?.map((item) => [item.id, item]));
  const chosen = new Set(selections(set).map(({ id }) => id));
  const count = set.slots.filter(Boolean).length;
  const lastSelected = config.lastSelectedLabel && count >= config.min
    ? set.slots.findLastIndex((item) => item !== null)
    : -1;
  const slotLabels = [
    ...Array.from({ length: config.max }, (_, index) => {
      const label = config.labels?.[index] ?? `波波 ${index + 1}`;
      return { slot: index, label: index === lastSelected ? `${label}（最大）` : label };
    }),
    ...(config.extras ?? []).map(({ key, label }) => ({ slot: key, label })),
  ];
  const cropItem = cropSlot === null ? null : at(set, cropSlot);
  const cropMedia = cropItem ? byId.get(cropItem.id) : null;

  function add(id: string) {
    if (chosen.has(id)) return;
    if (target !== null) {
      setSet(assign(set, target, fresh(id)));
      setTarget(null);
    } else {
      const empty = slotLabels.find(({ slot }) => typeof slot === "number" && !at(set, slot));
      if (empty) setSet(assign(set, empty.slot, fresh(id)));
    }
  }

  function move(from: number, to: number) {
    if (from === to || to < 0 || to >= config.max) return;
    const first = at(set, from);
    if (!first) return;
    setSet(assign(assign(set, from, at(set, to)), to, first));
  }

  function fill(recommended: boolean) {
    if (!all) return;
    const occupied = new Set(Object.values(set.extras).map(({ id }) => id));
    const pool = all.filter(({ id }) => recommended ? !occupied.has(id) : !chosen.has(id));
    if (recommended) pool.sort((a, b) => b.likeCount - a.likeCount);
    else for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    let next = recommended ? { ...set, slots: [] } : set;
    for (let i = 0; i < config.max; i++) {
      if (at(next, i)) continue;
      const item = pool.shift();
      if (!item) break;
      next = assign(next, i, fresh(item.id));
    }
    setTarget(null);
    setSet(next);
  }

  if (!all) return loadError
    ? <p role="alert">作品清单读取失败。 <button className={playButton} onClick={() => setRetry(retry + 1)}>重试</button></p>
    : <p role="status">正在取件…</p>;

  const available = narrowed ? filtered : all;
  return (
    <section aria-label="波波选图器" className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-serif text-xl">挑选标本 <span className={playMeta}>{count} / {config.max} · 至少 {config.min} 件</span></h2>
        <button type="button" className={playButton} onClick={() => fill(false)}>随机填满</button>
        <button type="button" className={playButton} onClick={() => fill(true)}>推荐套装</button>
      </div>
      {notice && <p role="status" className="text-sm text-vermilion">{notice}</p>}
      <ul className="flex flex-wrap gap-2" aria-label="已选槽位">
        {slotLabels.map(({ slot, label }) => {
          const entry = at(set, slot);
          const item = entry ? byId.get(entry.id) : undefined;
          const sortable = config.ordered && typeof slot === "number";
          return (
            <li key={slot} aria-label={label}
              draggable={sortable && !!entry}
              onDragStart={(event) => {
                if (!sortable || !entry) return;
                dragFrom.current = slot;
                event.dataTransfer.setData("text/plain", String(slot));
                event.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(event) => {
                if (!sortable || dragFrom.current === null) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setDragOver(slot);
              }}
              onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(null); }}
              onDrop={(event) => {
                event.preventDefault();
                if (sortable && dragFrom.current !== null) move(dragFrom.current, slot);
                dragFrom.current = null;
                setDragOver(null);
              }}
              onDragEnd={() => { dragFrom.current = null; setDragOver(null); }}
              data-highlight={target === slot || dragOver === slot}
              className="picker-slot" title={sortable && item ? "拖动交换顺序，也可以使用方向按钮" : undefined}>
              {item ? (
                <>
                  <p className={playMeta}>{sortable && <span aria-hidden="true" className="mr-1">⠿</span>}{label}</p>
                  {item.thumb && <img src={item.thumb} alt="" draggable={false} className="h-12 w-full object-contain" />}
                  <p className="truncate text-xs" title={item.name}>{item.name}</p>
                  <div className="picker-actions">
                    {config.circular && item.still && <button type="button" aria-label={`裁剪 ${label}`} onClick={() => setCropSlot(slot)}>裁剪</button>}
                    <button type="button" aria-label={`移除 ${label}`} onClick={() => setSet(assign(set, slot, null))}>移除</button>
                    {sortable && slot > 0 && <button type="button" aria-label={`${label} 上移`} onClick={() => move(slot, slot - 1)}>←</button>}
                    {sortable && slot < config.max - 1 && <button type="button" aria-label={`${label} 下移`} onClick={() => move(slot, slot + 1)}>→</button>}
                  </div>
                </>
              ) : (
                <button type="button" aria-pressed={target === slot} aria-controls={gridLabel} className="picker-slot-empty"
                  onClick={(event) => {
                    setTarget(target === slot ? null : slot);
                    if (target === slot) return;
                    resultsRef.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
                    if (event.detail === 0) searchRef.current?.focus({ preventScroll: true });
                  }}><span className={playMeta}>{label}</span><span>{target === slot ? "正在选择 · 取消" : "+ 选图"}</span></button>
              )}
            </li>
          );
        })}
      </ul>
      <div ref={resultsRef} className="flex scroll-mt-12 flex-wrap gap-2" role="search" aria-label="筛选游戏标本">
        <input ref={searchRef} type="search" aria-label="搜索标本" placeholder="搜索标本" className={playField}
          value={q} onChange={(event) => setQ(event.target.value)} />
        <select aria-label="标签筛选" className={playField} value={tag} onChange={(event) => setTag(event.target.value)}>
          <option value="">全部标签</option>
          {tags.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
        </select>
      </div>
      {target !== null && <p role="status" className="text-sm text-bone-dim">点击一件标本，填入 {slotLabels.find(({ slot }) => slot === target)?.label}。</p>}
      {filterError ? <p role="alert" className="text-sm text-vermilion">筛选失败。 <button className={playButton} onClick={() => setFilterRetry(filterRetry + 1)}>重试</button></p>
        : !available ? <p role="status">正在取件…</p>
        : available.length === 0 ? <p role="status">没有符合条件的标本。</p>
        : (
          <div id={gridLabel} className="grid max-h-[45dvh] grid-cols-3 gap-2 overflow-auto p-1 sm:grid-cols-6 lg:grid-cols-8">
            {available.map((item) => (
              <button type="button" key={item.id} aria-pressed={chosen.has(item.id)} title={item.name}
                disabled={chosen.has(item.id) || (target === null && count >= config.max)}
                className="picker-work min-w-0 border border-hair bg-ink-2 text-left disabled:opacity-50"
                onClick={() => add(item.id)}>
                {item.thumb ? <img src={item.thumb} alt="" loading="lazy" decoding="async" className="aspect-square w-full object-cover" />
                  : <span className="grid aspect-square place-items-center text-xs text-bone-dim">暂无静帧</span>}
                <span className="block truncate p-1 text-xs">{item.name}</span>
              </button>
            ))}
          </div>
        )}
      <button className={playButton} disabled={!fitsPicker(set, config)}
        onClick={() => onChoose({
          // Compact normal slots for games whose levels use array positions. Named slots keep their roles.
          set: { ...set, slots: set.slots.filter((item) => item !== null) },
          circular: config.circular,
          items: selections(set).flatMap(({ id }) => byId.has(id) ? [byId.get(id)!] : []),
        })}>使用这套波波</button>
      {cropSlot !== null && cropItem && cropMedia?.still && <CropDialog src={cropMedia.still}
        name={cropMedia.name} initial={cropItem.crop} onClose={() => setCropSlot(null)}
        onSave={(crop) => { setSet(assign(set, cropSlot, { ...cropItem, crop })); setCropSlot(null); }} />}
    </section>
  );
}
