"use client";

import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { toggleLikeAction } from "@/lib/social-actions";
import type { WallItem, WallPage } from "@/lib/query";
import { WALL_PAGE_SIZE } from "@/lib/wall-order";
import { wallHref } from "./format";
import { defaultMode, gridMode, wallModeIds, wallModes } from "./modes";
import type { Destination, JumpOptions } from "./modes/types";
import { resolveWallView } from "./modes/view";
import { useCurrentPlate } from "./use-current-plate";
import { useWallIndex } from "./use-wall-index";
import { WallContext, type WallFilter } from "./wall-context";

const NOTICE_MS = 4000;
const NO_COVERS: readonly string[] = [];
const WALL_VIEW_KEY = "bobo-wall-view";
const Screening = lazy(() => import("./Screening"));

export type WallProviderProps = {
  initial: WallPage;
  filter?: WallFilter;
  layout?: "grid" | "issues";
  coverIds?: readonly string[];
  requestedView?: string | null;
  children: ReactNode;
};

function rememberView(view: string) {
  try {
    window.localStorage.setItem(WALL_VIEW_KEY, view);
  } catch {
    // Private storage may be disabled. The URL still works.
  }
}

function restoreView(requested: string | null) {
  let remembered = null;
  try {
    remembered = window.localStorage.getItem(WALL_VIEW_KEY);
  } catch {
    // The URL can still choose the mode.
  }
  return resolveWallView(wallModeIds, requested, remembered);
}

export function WallProvider({ initial, filter, layout = "grid", coverIds = NO_COVERS, requestedView = null, children }: WallProviderProps) {
  const isHome = layout === "issues";
  const [view, setView] = useState(() => resolveWallView(wallModeIds, requestedView));
  const [viewReady, setViewReady] = useState(!isHome);
  const mode = isHome ? wallModes.find(({ id }) => id === view) ?? defaultMode : gridMode;
  const [items, setItems] = useState<WallItem[]>(initial.items);
  const [exhausted, setExhausted] = useState<boolean>(initial.nextCursor === null);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [destination, setDestination] = useState<Destination | null>(null);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [openIndex, setViewerIndex] = useState<number | null>(null);
  const [screening, setScreening] = useState<{ startId?: string } | null>(null);
  const cursorRef = useRef<string | null>(initial.nextCursor);
  const inFlightRef = useRef<Promise<boolean> | null>(null);
  const loadedIdsRef = useRef(new Set(initial.items.map(({ id }) => id)));
  const seenCursorsRef = useRef(new Set(initial.nextCursor ? [initial.nextCursor] : []));
  const jumpRef = useRef<Destination | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const handoffRef = useRef<string | null>(null);
  const transitionRef = useRef<ViewTransition | null>(null);
  const providerActiveRef = useRef(true);
  const screeningActiveRef = useRef(false);
  const fullscreenOwnedRef = useRef(false);
  const viewerTransitionRef = useRef<ViewTransition | null>(null);
  const closingViewerRef = useRef(false);

  // The server seeds covers first. Pagination and optimistic likes preserve that order.
  const [activeCoverId, setActiveCoverId] = useState(coverIds[0] ?? null);
  const { fullIndex, retryIndex, flipIndexLike } = useWallIndex(mode.usesSideIndex || mode.needsFullIndex, filter ?? {}, mode.id === "canvas");
  const ordered = mode.id === "canvas" && fullIndex?.works ? fullIndex.works : items;
  const [modeVersion, setModeVersion] = useState(0);
  const notifyModeReady = useCallback(() => setModeVersion(version => version + 1), []);
  const { currentId, setCurrentId, selectArrived } = useCurrentPlate(ordered, mode.observesPlateAnchors ? mode.id : null, activeCoverId);

  // SSR uses the URL alone. Restore browser-only preferences before handling deep links.
  useEffect(() => {
    if (!isHome) return;
    function syncView() {
      const url = new URL(window.location.href);
      const requested = url.searchParams.get("view");
      const entryView = window.history.state?.boboWallView;
      const next = resolveWallView(wallModeIds, requested,
        typeof entryView === "string" ? entryView : restoreView(null));
      if (requested !== null || entryView === next) rememberView(next);
      const canonical = next === defaultMode.id ? null : next;
      if (requested !== canonical || entryView !== next) {
        if (canonical === null) url.searchParams.delete("view");
        else url.searchParams.set("view", canonical);
        window.history.replaceState({ boboWallView: next }, "", url);
      }
      setView(next);
      setViewReady(true);
    }
    syncView();
    window.addEventListener("popstate", syncView);
    return () => window.removeEventListener("popstate", syncView);
  }, [isHome, requestedView]);

  useLayoutEffect(() => {
    providerActiveRef.current = true;
    return () => {
      providerActiveRef.current = false;
      transitionRef.current?.skipTransition();
      viewerTransitionRef.current?.skipTransition();
      screeningActiveRef.current = false;
      if (fullscreenOwnedRef.current && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);

  const loadMore = useCallback((): Promise<boolean> => {
    if (inFlightRef.current) return inFlightRef.current;
    const cursor = cursorRef.current;
    if (!cursor) return Promise.resolve(false);

    setLoading(true);
    setFailed(false);
    const request = (async () => {
      try {
        const query = new URLSearchParams({ cursor, limit: String(WALL_PAGE_SIZE) });
        if (filter?.tag) query.set("tag", filter.tag);
        if (filter?.q) query.set("q", filter.q);
        if (filter?.sort) query.set("sort", filter.sort);
        if (filter?.collectionSlug) query.set("collection", filter.collectionSlug);
        const response = await fetch(`/api/items?${query.toString()}`);
        if (!response.ok) throw new Error(`wall request failed: ${response.status}`);
        const page = (await response.json()) as WallPage;
        const additions = page.items.filter(({ id }) => {
          if (loadedIdsRef.current.has(id)) return false;
          loadedIdsRef.current.add(id);
          return true;
        });
        if (additions.length) setItems((previous) => [...previous, ...additions]);
        // A repeated cursor cannot make further progress even if the server says it can.
        const next = page.nextCursor;
        cursorRef.current = next && !seenCursorsRef.current.has(next) ? next : null;
        if (cursorRef.current) seenCursorsRef.current.add(cursorRef.current);
        setExhausted(cursorRef.current === null);
        return true;
      } catch {
        setFailed(true);
        return false;
      } finally {
        inFlightRef.current = null;
        setLoading(false);
      }
    })();
    inFlightRef.current = request;
    return request;
  }, [filter?.tag, filter?.q, filter?.sort, filter?.collectionSlug]);

  const jumpTo = useCallback(async (itemId: string, options?: JumpOptions) => {
    if (!itemId) return false;
    if (jumpRef.current?.itemId === itemId && jumpRef.current.issueId === options?.issueId) {
      if (options?.onArrive) jumpRef.current.onArrive = options.onArrive;
      return true;
    }
    const request = { itemId, ...options };
    jumpRef.current = request;
    if (coverIds.includes(itemId)) setActiveCoverId(itemId);
    setDestination(null);
    setLocating(mode.usesInfiniteScroll && !loadedIdsRef.current.has(itemId));
    try {
      if (mode.usesInfiniteScroll) {
        while (jumpRef.current === request && !loadedIdsRef.current.has(itemId) && cursorRef.current) {
          if (!(await loadMore())) break;
        }
        if (!loadedIdsRef.current.has(itemId)) return false;
      }
      if (jumpRef.current !== request) return false;
      setDestination(request);
      return true;
    } finally {
      if (jumpRef.current === request) {
        jumpRef.current = null;
        setLocating(false);
      }
    }
  }, [coverIds, loadMore, mode]);

  const jumpFromHash = useEffectEvent(() => {
    let anchor: string;
    try {
      anchor = decodeURIComponent(window.location.hash.slice(1));
    } catch {
      return;
    }
    if (anchor.startsWith("plate-")) void jumpTo(anchor.slice("plate-".length));
  });

  useEffect(() => {
    if (!viewReady) return;
    const onHashChange = () => jumpFromHash();
    onHashChange();
    window.addEventListener("hashchange", onHashChange);
    return () => {
      jumpRef.current = null;
      window.removeEventListener("hashchange", onHashChange);
    };
  }, [viewReady]);

  useLayoutEffect(() => {
    const id = handoffRef.current;
    if (!id) return;
    handoffRef.current = null;
    void jumpTo(id, { instant: true });
  }, [jumpTo]);

  const canLocate = mode.usesInfiniteScroll || !mode.needsFullIndex || fullIndex !== null;
  useLayoutEffect(() => {
    if (!destination || !canLocate) return;
    const result = mode.jumpTo({
      ...destination,
      onArrive: () => {
        if (!destination.issueId) {
          if (!mode.observesPlateAnchors) setCurrentId(destination.itemId);
          else if (destination.instant) selectArrived(destination.itemId);
        }
        destination.onArrive?.();
      },
    });
    if (!result) return;
    const hash = `#${encodeURIComponent(result.anchor)}`;
    if (window.location.hash !== hash) window.history.replaceState(isHome ? { boboWallView: mode.id } : null, "", hash);
    return result.cleanup;
  }, [destination, mode, canLocate, isHome, selectArrived, setCurrentId, modeVersion]);

  function switchMode(id: string, itemId?: string) {
    if (!isHome || id === mode.id || !wallModeIds.includes(id) || transitionRef.current) return;
    let transition: ViewTransition | null = null;
    const sourceLocation = window.location.pathname + window.location.search;
    const apply = () => {
      if (!providerActiveRef.current || window.location.pathname + window.location.search !== sourceLocation ||
          (transitionRef.current && transitionRef.current !== transition)) return;
      jumpRef.current = null;
      handoffRef.current = itemId ?? currentId;
      rememberView(id);
      window.history.replaceState({ boboWallView: id }, "", wallHref({ ...filter, view: id }) + window.location.hash);
      flushSync(() => {
        setLocating(false);
        setDestination(null);
        setView(id);
      });
    };

    if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      transitionRef.current = null;
      apply();
      return;
    }
    const root = document.documentElement;
    root.dataset.wallModeTransition = "";
    transition = document.startViewTransition(apply);
    transitionRef.current = transition;
    const cleanup = () => {
      if (transitionRef.current !== transition) return;
      delete root.dataset.wallModeTransition;
      transitionRef.current = null;
    };
    void transition.finished.then(cleanup, cleanup);
  }

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!mode.usesInfiniteScroll || mode.observesOwnEnd || !sentinel || exhausted || failed) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!jumpRef.current && entries.some((entry) => entry.isIntersecting)) void loadMore();
      },
      { rootMargin: "900px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [mode, loadMore, exhausted, failed, locating]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const findWallMedia = useCallback((id: string) => {
    const candidates = [...document.querySelectorAll<HTMLElement>("[data-item-media]")].filter(element =>
      element.dataset.itemMedia === id && !element.closest(".lb-overlay"));
    const visible = candidates.filter(element => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 0 && rect.height > 0 && rect.bottom > 41 && rect.top < innerHeight &&
        rect.right > 0 && rect.left < innerWidth && style.visibility !== "hidden" && Number(style.opacity) > 0;
    });
    const focused = document.activeElement;
    return visible.find(element => focused?.contains(element)) ??
      visible.find(element => element instanceof HTMLVideoElement && !element.paused) ?? visible[0] ?? null;
  }, []);

  const transitionViewer = useCallback((source: HTMLElement | null, update: () => void, target: () => HTMLElement | null) => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!source || !document.startViewTransition || reduced || viewerTransitionRef.current) {
      update();
      return;
    }
    const root = document.documentElement;
    source.style.viewTransitionName = "lightbox-media";
    root.dataset.lightboxTransition = "";
    let destination: HTMLElement | null = null;
    const transition = document.startViewTransition(() => {
      source.style.removeProperty("view-transition-name");
      flushSync(update);
      destination = target();
      if (destination) destination.style.viewTransitionName = "lightbox-media";
    });
    viewerTransitionRef.current = transition;
    const cleanup = () => {
      source.style.removeProperty("view-transition-name");
      (destination as HTMLElement | null)?.style.removeProperty("view-transition-name");
      if (viewerTransitionRef.current === transition) {
        viewerTransitionRef.current = null;
        delete root.dataset.lightboxTransition;
      }
    };
    void transition.finished.then(cleanup, cleanup);
  }, []);

  const setOpenIndex = useCallback((index: number | null) => {
    if (index === null || openIndex !== null) {
      setViewerIndex(index);
      return;
    }
    const item = ordered[index];
    if (!item) return;
    transitionViewer(findWallMedia(item.id), () => setViewerIndex(index), () =>
      document.querySelector<HTMLElement>(".lb-overlay [data-item-media]"));
  }, [findWallMedia, openIndex, ordered, transitionViewer]);

  const closeViewer = useCallback(() => {
    if (closingViewerRef.current || openIndex === null) return;
    closingViewerRef.current = true;
    const id = ordered[openIndex]?.id;
    const finish = () => {
      if (!providerActiveRef.current) return;
      const target = id ? findWallMedia(id) : null;
      const source = document.querySelector<HTMLElement>(".lb-overlay [data-item-media]");
      const overlay = document.querySelector<HTMLElement>(".lb-overlay");
      if (overlay && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const animation = overlay.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: "forwards" });
        const complete = () => {
          if (!providerActiveRef.current) return;
          setViewerIndex(null);
          closingViewerRef.current = false;
          requestAnimationFrame(() => target?.closest<HTMLElement>("button, a, [tabindex]")?.focus({ preventScroll: true }));
        };
        void animation.finished.then(complete, complete);
        return;
      }
      transitionViewer(source && target ? source : null, () => setViewerIndex(null), () => target);
      closingViewerRef.current = false;
      if (target) requestAnimationFrame(() => target.closest<HTMLElement>("button, a, [tabindex]")?.focus({ preventScroll: true }));
    };
    if (!id || findWallMedia(id)) { finish(); return; }
    let done = false;
    const arrive = () => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      // Virtualized modes mount the destination after the camera update commits.
      requestAnimationFrame(() => requestAnimationFrame(finish));
    };
    const timer = window.setTimeout(arrive, 1200);
    void jumpTo(id, { instant: true, onArrive: arrive }).then(found => { if (!found) arrive(); }, arrive);
  }, [findWallMedia, jumpTo, openIndex, ordered, transitionViewer]);

  const startScreening = useCallback((startId?: string) => {
    if (screeningActiveRef.current) return;
    screeningActiveRef.current = true;
    setViewerIndex(null);
    setScreening({ startId });
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      void document.documentElement.requestFullscreen().then(() => {
        fullscreenOwnedRef.current = true;
        if (!screeningActiveRef.current && document.fullscreenElement) {
          fullscreenOwnedRef.current = false;
          void document.exitFullscreen().catch(() => {});
        }
      }).catch(() => {});
    }
  }, []);

  const stopScreening = useCallback((itemId?: string) => {
    if (!screeningActiveRef.current) return;
    screeningActiveRef.current = false;
    setScreening(null);
    if (fullscreenOwnedRef.current && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    fullscreenOwnedRef.current = false;
    if (itemId) void jumpTo(itemId, { instant: true });
  }, [jumpTo]);

  /** One flip, used before and after the round trip: the count answers the click at once. */
  const flipLike = useCallback((itemId: string) => {
    flipIndexLike(itemId);
    setItems((previous) =>
      previous.map((entry) =>
        entry.id === itemId
          ? {
              ...entry,
              likedByMe: !entry.likedByMe,
              likeCount: Math.max(entry.likeCount + (entry.likedByMe ? -1 : 1), 0),
            }
          : entry,
      ),
    );
  }, [flipIndexLike]);

  const toggleLike = useCallback(
    (itemId: string) => {
      flipLike(itemId);
      void toggleLikeAction(itemId)
        .then((result) => {
          if (result.ok) return;
          flipLike(itemId);
          setNotice(result.message);
        })
        .catch(() => {
          flipLike(itemId);
          setNotice("点赞没能送出，再试一次");
        });
    },
    [flipLike],
  );

  return (
    <WallContext.Provider value={{
      mode, isHome, filter, switchMode, jumpTo, loadedItems: ordered, coverIds, activeCoverId, setActiveCoverId,
      currentId, setCurrentId, selectArrived, fullIndex, retryIndex, loadMore, notifyModeReady,
      sentinelRef, exhausted, loading, locating, failed, notice,
      openIndex, setOpenIndex, closeViewer, startScreening, toggleLike,
    }}>
      {children}
      {screening ? <Suspense fallback={<div className="screening-loading" role="status">正在准备放映… <button type="button" onClick={() => stopScreening(screening.startId)}>退出</button></div>}>
        <Screening filter={filter} startId={screening.startId} onExit={stopScreening} />
      </Suspense> : null}
    </WallContext.Provider>
  );
}
