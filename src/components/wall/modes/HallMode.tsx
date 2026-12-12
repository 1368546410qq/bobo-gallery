"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { WallItem } from "@/lib/query";
import { Featured } from "../Featured";
import { OpeningExhibition } from "../OpeningExhibition";
import { useNearViewport } from "../Plate";
import { formatDate, specimenNo } from "../format";
import { plateId } from "../plate-anchor";
import { usePlatePlayback } from "../use-plate-playback";
import { useWall } from "../wall-context";
import { groupByMonth, type IssueGroup } from "./IssuesMode";
import { useHallRoom } from "./use-hall-room";
import { AnimatedTitle } from "@/components/site/AnimatedTitle";
import { ArtworkImage } from "../ArtworkImage";

function HallWork({ item, index, active }: { item: WallItem; index: number; active: boolean }) {
  const { setOpenIndex, toggleLike, openIndex } = useWall();
  const [hovered, setHovered] = useState(false);
  const { ref, near } = useNearViewport(index <= 8 || !item.loop);
  const play = near && (active || hovered) && openIndex === null;
  const { videoRef, centerRef, setMouseInside } = usePlatePlayback(item.loop, play, true);
  const title = item.title ?? item.originalName;
  return (
    <article id={plateId(item.id)} className="hall-work" data-hall-item={item.id} data-current={active}
      style={{ width: `calc(var(--hall-media-height) * ${item.width / item.height})` }}
      onPointerEnter={(event) => { if (event.pointerType === "mouse") { setHovered(true); setMouseInside(true); } }}
      onPointerLeave={() => { setHovered(false); setMouseInside(false); }}>
      <button type="button" className="hall-image" aria-label={`${specimenNo(index)}，${title}，打开灯箱`} onClick={() => setOpenIndex(index - 1)}>
        <span ref={ref} className="hall-near" aria-hidden />
        <ArtworkImage blurDataUrl={item.blurDataUrl} data-item-media={item.id} src={active && near ? item.preview ?? item.thumb : item.thumb} alt=""
          width={item.width} height={item.height} loading={index <= 8 ? "eager" : "lazy"} decoding="async" />
        {item.loop && play ? <>
          <span ref={centerRef} className="plate-center" aria-hidden />
          <video ref={videoRef} data-item-media={item.id} src={item.loop} poster={item.thumb}
            muted playsInline loop preload="none" aria-hidden />
        </> : null}
      </button>
      <div className="hall-label">
        <div><p className="hall-name">{title}</p><p>{specimenNo(index)} · {formatDate(item.createdAt)}</p></div>
        <button type="button" aria-pressed={item.likedByMe} aria-label={`${item.likedByMe ? "取消赞" : "点赞"}，当前 ${item.likeCount} 个赞`}
          onClick={() => toggleLike(item.id)}><span aria-hidden>{item.likedByMe ? "♥" : "♡"}</span> {item.likeCount}</button>
      </div>
    </article>
  );
}

function HallRoom({ group, last }: { group: IssueGroup; last: boolean }) {
  const { currentId, setCurrentId, loadMore, exhausted, failed, loading, locating } = useWall();
  const [position, setPosition] = useState(0);
  const roomRef = useHallRoom(group.entries.length, (index) => {
    setPosition(index);
    setCurrentId(group.entries[index]!.item.id);
  }, () => {
    if (last && !exhausted && !failed && !loading && !locating) void loadMore();
  });
  const key = group.key.slice(0, 7);
  const [year, month] = key.split("-");
  return (
    <section ref={roomRef} id={`issue-${group.key}`} className="hall-room" aria-label={`${group.title}展厅`}>
      <h2 className="hall-mobile-heading">{group.title}<span>本厅 {group.entries.length} 件</span></h2>
      <div className="hall-sticky">
        <div className="hall-viewport" tabIndex={0} role="region" aria-label={`${group.title}作品，可用左右方向键逐件浏览`}>
          <div className="hall-track">
            <div className="hall-entrance"><h2 aria-label={`${year} 年 ${month} 月`}><AnimatedTitle text={month} /></h2><p>{year} 年 · 本厅 {group.entries.length} 件</p></div>
            {group.entries.map(({ item, index }) => <HallWork key={item.id} item={item} index={index} active={currentId === item.id} />)}
            <span className="hall-tail" aria-hidden />
          </div>
        </div>
        <div className="hall-progress" aria-label={`展厅进度，第 ${position + 1} 件，共 ${group.entries.length} 件`}>
          <span className="hall-progress-track"><span className="hall-progress-fill" /></span>
          <span>第 {position + 1} / {group.entries.length} 件</span>
        </div>
      </div>
    </section>
  );
}

export function HallMode() {
  const { loadedItems, coverIds, activeCoverId, setActiveCoverId, openIndex, setOpenIndex, setCurrentId, currentId, jumpTo } = useWall();
  const covers = loadedItems.slice(0, coverIds.length);
  const groups = groupByMonth(loadedItems.slice(covers.length), covers.length);
  const deck = useRef<HTMLDivElement>(null);
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || openIndex !== null ||
        document.querySelector("dialog[open]") || (event.key !== "ArrowLeft" && event.key !== "ArrowRight") ||
        (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable], nav, header"))) return;
    const group = groups.find(group => group.entries.some(entry => entry.item.id === currentId));
    if (!group) return;
    const index = group.entries.findIndex(entry => entry.item.id === currentId);
    const next = group.entries[index + (event.key === "ArrowRight" ? 1 : -1)];
    if (next) { event.preventDefault(); void jumpTo(next.item.id); }
  });
  useEffect(() => {
    const handle = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);
  useEffect(() => {
    const feature = deck.current?.querySelector(".feature");
    if (!feature || !activeCoverId) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) setCurrentId(activeCoverId);
    }, { rootMargin: "-42% 0px -42% 0px" });
    observer.observe(feature);
    return () => observer.disconnect();
  }, [activeCoverId, setCurrentId]);
  return <div ref={deck} className="hall-deck">
    {covers.length > 1 ? <OpeningExhibition covers={covers} activeId={activeCoverId} onSelect={setActiveCoverId}
      onOpen={setOpenIndex} lightboxOpen={openIndex !== null} />
      : covers[0] ? <Featured item={covers[0]} onOpen={() => setOpenIndex(0)} /> : null}
    {groups.map((group, index) => <HallRoom key={group.key} group={group} last={index === groups.length - 1} />)}
  </div>;
}
