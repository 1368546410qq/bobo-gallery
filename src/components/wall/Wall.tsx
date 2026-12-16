"use client";

import type { ReactNode } from "react";
import { BackToTop } from "@/components/site/BackToTop";
import { GalleryIndex } from "./GalleryIndex";
import { Lightbox } from "./Lightbox";
import { WallProvider, type WallProviderProps } from "./WallProvider";
import { useWall } from "./wall-context";

export { WallContext } from "./wall-context";

/** Fixed grid used by collection pages. */
export function Wall({ empty, ...props }: Omit<WallProviderProps, "children"> & { empty: ReactNode }) {
  return <WallProvider {...props}><WallContent empty={empty} /></WallProvider>;
}

export function HomeWall({ empty }: { empty: ReactNode }) {
  const { mode } = useWall();
  const readerClass = mode.id === "reader" ? "reader-main " : "";
  const indexGutter = mode.usesSideIndex ? "home-gallery-main " : "";
  return (
    <main className={mode.id === "canvas" ? "canvas-main" : `${readerClass}${indexGutter}mx-auto max-w-[1500px] px-3 pb-4 pt-3 sm:px-6 sm:pt-5`}>
      <WallContent empty={empty} />
    </main>
  );
}

function WallContent({ empty }: { empty: ReactNode }) {
  const {
    mode, isHome, loadedItems, fullIndex, retryIndex, sentinelRef, exhausted, loading,
    locating, failed, loadMore, notice, openIndex, closeViewer, setOpenIndex,
  } = useWall();
  const { Render, usesInfiniteScroll, usesSideIndex, needsFullIndex } = mode;
  const index = usesSideIndex ? <GalleryIndex /> : isHome && mode.id !== "canvas" ? <BackToTop /> : null;
  if (needsFullIndex && !usesInfiniteScroll && !fullIndex) return <>{index}<p role="status">正在读取索引…</p></>;
  if (needsFullIndex && !usesInfiniteScroll && fullIndex?.failed) {
    return <>{index}<button type="button" className="index-retry" onClick={retryIndex}>重试索引</button></>;
  }
  if (loadedItems.length === 0 && !fullIndex?.items.length) return <>{index}{empty}</>;

  return (
    <>
      {index}
      <Render />
      {usesInfiniteScroll ? (
        <>
          <div ref={sentinelRef} aria-hidden className="h-px w-full" />

          <div className="flex items-center justify-center gap-4 py-10 font-mono-label text-[10px] text-bone-dim">
            {failed ? (
              <>
                <span>取件失败</span>
                <button type="button" className="border border-hair px-2 py-1 hover:text-bone" onClick={() => void loadMore()}>
                  重试
                </button>
              </>
            ) : loading || locating ? (
              <span>正在取件…</span>
            ) : exhausted ? (
              <span>已到柜底 · 共 {loadedItems.length} 件</span>
            ) : (
              <span />
            )}
          </div>
        </>
      ) : null}

      {notice ? (
        <div
          role="status"
          className="fixed left-1/2 top-[calc(var(--wall-header,41px)+7px)] z-[70] -translate-x-1/2 border border-hair bg-ink-2 px-3 py-1.5 font-mono-label text-[10px] text-bone-dim shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
        >
          {notice}
        </div>
      ) : null}

      {openIndex !== null ? (
        <Lightbox items={loadedItems} index={openIndex} onClose={closeViewer}
          onIndexChange={setOpenIndex} restoreFocus={mode.id !== "reader" && mode.id !== "canvas"} />
      ) : null}
    </>
  );
}
