"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import type { ReaderMetadata, WallItem } from "@/lib/query";
import { formatDate, formatDims, kindName, specimenNo, wallHref } from "../format";
import { plateId } from "../plate-anchor";
import { usePlatePlayback } from "../use-plate-playback";
import { useWall } from "../wall-context";
import { readerPages, readerPreviewRange } from "./reader-model";
import { useReaderMetadata } from "./use-reader-metadata";
import { AnimatedTitle } from "@/components/site/AnimatedTitle";
import { ArtworkImage } from "../ArtworkImage";

const INTERACTIVE = "input, select, textarea, [contenteditable], [role='combobox'], .catalog-drawer, [role='dialog'], nav";
const number = (value: number) => String(value).padStart(2, "0");

function readingDirection(event: KeyboardEvent) {
  if (event.key === "ArrowDown" || event.key === "PageDown") return 1;
  if (event.key === "ArrowUp" || event.key === "PageUp") return -1;
  if (event.code === "Space" || event.key === " ") {
    if (event.target instanceof Element && event.target.closest("button, a, [role='button'], summary")) return 0;
    return event.shiftKey ? -1 : 1;
  }
  return 0;
}

function ReaderWork({ item, extra, position, coverCount, nearby, active }: {
  item: WallItem;
  extra?: ReaderMetadata | null;
  position: number;
  coverCount: number;
  nearby: boolean;
  active: boolean;
}) {
  const { filter, switchMode, setOpenIndex, toggleLike } = useWall();
  const { videoRef, centerRef, setMouseInside } = usePlatePlayback(item.loop, active, true);
  const title = item.title ?? item.originalName;
  const identifier = specimenNo(position + 1);
  const image = (nearby ? item.preview : null) ?? item.thumb;
  const blur = extra?.blurDataUrl ?? item.blurDataUrl;
  const tags = extra?.tagList ?? item.tagList;
  const originHref = `${wallHref({ ...filter, view: "issues" })}#${encodeURIComponent(plateId(item.id))}`;

  function returnToWall(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    switchMode("issues", item.id);
  }

  return (
    <article id={plateId(item.id)} className="reader-screen reader-work" data-reader-item={item.id} tabIndex={-1} aria-label={`${identifier}，${title}`}>
      {blur && nearby ? <div className="reader-blur" style={{ backgroundImage: `url(${JSON.stringify(blur)})` }} aria-hidden /> : null}
      <div className="reader-work-body">
        <button type="button" className="reader-image" aria-label={`${identifier}，${title}，打开灯箱`}
          onClick={() => setOpenIndex(position)}
          onPointerEnter={(event) => { if (event.pointerType === "mouse") setMouseInside(true); }}
          onPointerLeave={() => setMouseInside(false)}>
          <span ref={centerRef} aria-hidden />
          {active && item.loop ? (
            <video ref={videoRef} data-item-media={item.id} src={item.loop} poster={image} muted loop playsInline preload="none" aria-hidden />
          ) : (
            <ArtworkImage blurDataUrl={blur} data-item-media={item.id} src={image} alt="" width={item.width} height={item.height}
              loading={nearby ? "eager" : "lazy"} decoding="async" />
          )}
        </button>
        <div className="reader-label">
          <span className="reader-number" aria-hidden>{identifier}</span>
          {position < coverCount ? <p className="reader-kicker">开幕展 {position + 1} / {coverCount}</p> : null}
          <h2 className="reader-title">{title}</h2>
          <p className="reader-meta">
            {formatDate(item.createdAt)}<span aria-hidden> · </span>{formatDims(item.width, item.height)}<span aria-hidden> · </span>{kindName(item.kind)}
          </p>
          {tags.length ? <ul className="reader-tags" aria-label="作品标签">
            {tags.map(({ name, slug }) => <li key={slug}><Link prefetch={false} href={wallHref({ ...filter, tag: slug, view: "reader" })}>#{name}</Link></li>)}
          </ul> : null}
          <div className="reader-actions">
            <button type="button" aria-pressed={item.likedByMe}
              aria-label={`${item.likedByMe ? "取消赞" : "点赞"}，当前 ${item.likeCount} 个赞`}
              onClick={() => toggleLike(item.id)}>
              <span aria-hidden>{item.likedByMe ? "♥" : "♡"}</span> {item.likeCount}
            </button>
            <a href={originHref} onClick={returnToWall}>在墙上查看</a>
          </div>
        </div>
      </div>
    </article>
  );
}

export function ReaderMode() {
  const wall = useWall();
  const { loadedItems, coverIds, currentId, setCurrentId, fullIndex, exhausted, loading, locating, failed, loadMore, openIndex } = wall;
  const deck = useRef<HTMLDivElement>(null);
  const [visibleScreen, setVisibleScreen] = useState<string | null>(null);
  const [atScreen, setAtScreen] = useState<string | null>(null);
  const pages = useMemo(() => readerPages(loadedItems, coverIds, fullIndex?.failed ? undefined : fullIndex?.items), [loadedItems, coverIds, fullIndex]);
  const firstScreen = pages[0]?.kind === "chapter" ? `issue-${pages[0].month}` : loadedItems[0] ? plateId(loadedItems[0].id) : null;
  const position = Math.max(0, loadedItems.findIndex(({ id }) => id === currentId));
  const previewPositions = readerPreviewRange(position, loadedItems.length);
  const metadata = useReaderMetadata(previewPositions.map((i) => loadedItems[i]!).filter((item) => !coverIds.includes(item.id)).map(({ id }) => id));
  const total = fullIndex && !fullIndex.failed ? fullIndex.items.length : loadedItems.length;
  // Position-only changes to metadata must not be used as intersection measurements.
  const screenCount = pages.length;

  useLayoutEffect(() => {
    document.documentElement.dataset.wallReader = "";
    return () => { delete document.documentElement.dataset.wallReader; };
  }, []);

  useEffect(() => {
    if (!deck.current) return;
    const node = deck.current;
    const visible = new Set<HTMLElement>();
    let observer: IntersectionObserver;
    function watch() {
      observer?.disconnect();
      visible.clear();
      const height = document.documentElement.clientHeight;
      observer = new IntersectionObserver((entries) => {
        for (const { target, isIntersecting } of entries) {
          if (isIntersecting) visible.add(target as HTMLElement);
          else visible.delete(target as HTMLElement);
        }
        // The 2px center band can briefly intersect two adjacent pages.
        const middle = height / 2;
        let nearest: HTMLElement | undefined;
        let distance = Infinity;
        for (const screen of visible) {
          const rect = screen.getBoundingClientRect();
          const next = Math.abs((rect.top + rect.bottom) / 2 - middle);
          if (next < distance) { nearest = screen; distance = next; }
        }
        setVisibleScreen(nearest?.id ?? null);
        if (nearest?.dataset.readerItem) setCurrentId(nearest.dataset.readerItem);
      }, { rootMargin: `-${Math.max(0, Math.floor(height / 2) - 1)}px 0px -${Math.max(0, Math.ceil(height / 2) - 1)}px 0px` });
      for (const screen of node.querySelectorAll(".reader-screen")) observer.observe(screen);
    }
    watch();
    // Separate observer catches the settled screen after an animated snap. The center band
    // only reports boundary crossings, not the end of the scroll.
    const settled = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.995) setAtScreen(entry.target.id);
        else setAtScreen((previous) => previous === entry.target.id ? null : previous);
      }
    }, { threshold: [0.995] });
    for (const screen of node.querySelectorAll(".reader-screen")) settled.observe(screen);
    window.addEventListener("resize", watch);
    return () => { observer?.disconnect(); settled.disconnect(); window.removeEventListener("resize", watch); };
  }, [screenCount, setCurrentId]);

  useEffect(() => {
    if (!visibleScreen || exhausted || failed || loading || locating) return;
    const screens = deck.current?.querySelectorAll(".reader-screen");
    if (!screens || !screens.length) return;
    const activePage = Array.from(screens).findIndex((candidate) => candidate.id === visibleScreen);
    if (activePage >= 0 && screens.length - 1 - activePage <= 3) void loadMore();
  }, [visibleScreen, screenCount, exhausted, failed, loading, locating, loadMore]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || openIndex !== null ||
        document.querySelector("dialog[open]") || (event.target instanceof Element && event.target.closest(INTERACTIVE))) return;
      const delta = readingDirection(event);
      if (!delta) return;
      const screens = Array.from(deck.current?.querySelectorAll<HTMLElement>(".reader-screen") ?? []);
      const current = screens.findIndex((screen) => screen.id === (visibleScreen ?? firstScreen));
      const next = screens[current + delta];
      if (!next) return;
      event.preventDefault();
      const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
      next.scrollIntoView({ block: "start", behavior });
      // A focused control must not remain in a panel that has just moved off-screen.
      if (event.target instanceof HTMLElement && event.target.closest(".reader-screen") && !event.repeat) {
        next.focus({ preventScroll: true });
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visibleScreen, firstScreen, openIndex]);

  return (
    <div ref={deck} className="reader-deck" aria-label="逐件阅览">
      {pages.map((page) => {
        if (page.kind === "chapter") {
          const [year, month] = page.month.split("-");
          return <section key={page.month} id={`issue-${page.month}`} className="reader-screen reader-chapter" tabIndex={-1} aria-label={`${year} 年 ${month} 月`}>
            <h2><AnimatedTitle text={month} /></h2>
            <p>{year} 年 · 本期 {page.count} 件</p>
          </section>;
        }
        const item = loadedItems[page.position]!;
        return <ReaderWork key={item.id} item={item} extra={metadata.get(item.id)} position={page.position}
          coverCount={coverIds.length} nearby={previewPositions.includes(page.position)}
          active={openIndex === null && atScreen === plateId(item.id)} />;
      })}
      <p className="reader-progress" aria-label={`第 ${position + 1} 件，共 ${total} 件`}>
        {number(position + 1)} <span aria-hidden>/</span> {number(total)}
      </p>
    </div>
  );
}
