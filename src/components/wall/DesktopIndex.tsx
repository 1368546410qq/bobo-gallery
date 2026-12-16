import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import type { WallIndexItem } from "@/lib/query";
import { formatDate, kindName, specimenNo } from "./format";
import type { IndexGroup } from "./index-model";

const canUseAnchor = () => CSS.supports("anchor-name: --index-preview") && CSS.supports("left: anchor(right)")
  && CSS.supports("position-try-fallbacks: --catalog-preview-above");
const labelId = (key: string) => `index-month-${key}`;

type Preview = { item: WallIndexItem; anchor: HTMLElement };

type Props = {
  groups: IndexGroup[];
  ordered: WallIndexItem[];
  loaded: ReadonlySet<string>;
  currentId: string | null;
  choose: (id: string, issueId?: string) => void;
  status: ReactNode;
};

export function DesktopIndex({ groups, ordered, loaded, currentId, choose, status }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [keyboardId, setKeyboardId] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const rail = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const ticks = useRef(new Map<string, HTMLButtonElement>());
  const keyboardAnchor = useRef<HTMLElement | null>(null);
  const reflowAnchor = useRef<{ row: HTMLElement; top: number } | null>(null);
  const activeGroup = groups.find((group) => group.items.some(({ id }) => id === currentId));
  const compact = ordered.length > 300;

  function expand() {
    window.clearTimeout(timer.current);
    setExpanded(true);
  }

  function pointerEntered(event: MouseEvent<HTMLElement>) {
    if (!expanded) {
      const target = event.target as HTMLElement;
      const row = target.closest<HTMLElement>(".catalog-tick, .catalog-month");
      if (row) reflowAnchor.current = { row, top: row.getBoundingClientRect().top };
    }
    expand();
  }

  function collapse() {
    window.clearTimeout(timer.current);
    const active = currentId ? ticks.current.get(currentId) : undefined;
    const focused = rail.current?.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
    const retained = focused?.closest<HTMLElement>(".catalog-tick, .catalog-month") ?? active;
    if (expanded && retained) {
      reflowAnchor.current = { row: retained, top: retained.getBoundingClientRect().top };
    }
    setExpanded(false);
    setPreview(null);
    setKeyboardId(null);
    keyboardAnchor.current = null;
  }

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useLayoutEffect(() => {
    const anchor = reflowAnchor.current;
    reflowAnchor.current = null;
    if (anchor && rail.current) {
      rail.current.scrollTop += anchor.row.getBoundingClientRect().top - anchor.top;
    }
  }, [expanded]);

  useEffect(() => {
    if (!currentId || !rail.current) return;
    const active = ticks.current.get(currentId);
    const viewport = rail.current.getBoundingClientRect();
    const row = active?.getBoundingClientRect();
    if (!row || !viewport.height) return;
    const inset = 8;
    if (row.top < viewport.top + inset) rail.current.scrollTop += row.top - viewport.top - inset;
    if (row.bottom > viewport.bottom - inset) rail.current.scrollTop += row.bottom - viewport.bottom + inset;
  }, [currentId, activeGroup, groups]);

  useLayoutEffect(() => {
    const popover = tip.current;
    if (!expanded || !preview || !popover || canUseAnchor()) return;
    const place = () => {
      const { top, right, height } = preview.anchor.getBoundingClientRect();
      popover.style.left = `${Math.min(right + 8, window.innerWidth - popover.offsetWidth - 8)}px`;
      const minTop = rail.current?.getBoundingClientRect().top ?? 0;
      popover.style.top = `${Math.max(minTop, Math.min(top + (height - popover.offsetHeight) / 2, window.innerHeight - popover.offsetHeight - 8))}px`;
    };
    const list = rail.current;
    const resize = new ResizeObserver(place);
    resize.observe(preview.anchor);
    resize.observe(popover);
    list?.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    place();
    return () => {
      resize.disconnect();
      list?.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [expanded, preview]);

  function keyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      collapse();
      return;
    }
    const target = event.target as HTMLElement;
    if (event.key === "Enter" && keyboardId && target === keyboardAnchor.current) {
      event.preventDefault();
      choose(keyboardId);
      return;
    }
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    if (!ordered.length) return;
    event.preventDefault();
    const start = ordered.findIndex(({ id }) => id === (keyboardId ?? target.dataset.itemId ?? currentId));
    const next = ordered[Math.max(0, Math.min(ordered.length - 1, start + (event.key === "ArrowDown" ? 1 : -1)))];
    if (!next) return;
    const group = groups.find((entry) => entry.items.includes(next));
    const anchor = ticks.current.get(next.id) ?? (group && document.getElementById(labelId(group.key)));
    if (!anchor) return;
    expand();
    anchor.focus({ preventScroll: true });
    anchor.scrollIntoView({ block: "nearest", inline: "nearest" });
    keyboardAnchor.current = anchor;
    setKeyboardId(next.id);
    setPreview({ item: next, anchor });
  }

  return (
    <nav
      className="catalog-index"
      aria-label="馆藏索引"
      data-expanded={expanded}
      onMouseEnter={pointerEntered}
      onMouseLeave={() => {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(collapse, 300);
      }}
      onFocus={(event) => {
        if (event.target !== keyboardAnchor.current) {
          keyboardAnchor.current = null;
          setKeyboardId(null);
        }
        if (event.target.matches(":focus-visible")) expand();
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) collapse();
      }}
      onKeyDown={keyDown}
    >
      <div ref={rail} className="catalog-index-scroll">
        {groups.length === 0 ? <div className="catalog-index-status" role="status">{status}</div> : null}
        {groups.map((group) => {
          const isActive = group === activeGroup;
          const hasTicks = group.key === "cover" || !compact || isActive;
          const first = group.items[0]!;
          return (
            <div key={group.key} className="catalog-index-group">
              <button
                type="button"
                id={labelId(group.key)}
                className="catalog-month"
                data-current={isActive}
                data-anchor={preview?.anchor.id === labelId(group.key)}
                aria-label={group.key === "cover" ? group.label : `${group.key}，${group.items.length} 件`}
                onClick={() => choose(first.id, group.key === "cover" ? undefined : `issue-${group.key}`)}
              >
                {group.label}{!hasTicks && <span className="catalog-count">{group.items.length}</span>}
              </button>
              {hasTicks && group.items.map((item) => (
                <button
                  key={item.id}
                  id={`index-tick-${item.id}`}
                  ref={(element) => { if (element) ticks.current.set(item.id, element); else ticks.current.delete(item.id); }}
                  type="button"
                  tabIndex={(keyboardId ?? currentId ?? ordered[0]?.id) === item.id ? 0 : -1}
                  aria-current={item.id === currentId ? "location" : undefined}
                  aria-label={`${specimenNo(item.index)}，${item.name}，${kindName(item.kind)}`}
                  className="catalog-tick"
                  data-item-id={item.id}
                  data-loaded={loaded.has(item.id)}
                  data-anchor={preview?.anchor.id === `index-tick-${item.id}`}
                  onPointerEnter={(event) => setPreview({ item, anchor: event.currentTarget })}
                  onPointerLeave={() => setPreview((old) => old?.item.id === item.id ? null : old)}
                  onFocus={(event) => {
                    if (event.currentTarget.matches(":focus-visible")) setPreview({ item, anchor: event.currentTarget });
                  }}
                  onBlur={() => {
                    keyboardAnchor.current = null;
                    setKeyboardId(null);
                    setPreview((old) => old?.item.id === item.id ? null : old);
                  }}
                  onClick={() => choose(item.id)}
                >
                  <span aria-hidden className="catalog-tick-mark"><span />{item.kind !== "image" && <i />}</span>
                  <span aria-hidden className="catalog-tick-name">{item.name}</span>
                </button>
              ))}
            </div>
          );
        })}
      </div>
      {expanded && preview && (
        <div key={preview.item.id} ref={tip} className="catalog-preview" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview.item.thumb} alt="" decoding="async" />
          <span className="plate-name">{preview.item.name}</span>
          <span className="plate-meta">{specimenNo(preview.item.index)} · {formatDate(preview.item.createdAt)}</span>
        </div>
      )}
    </nav>
  );
}
