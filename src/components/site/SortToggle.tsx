import type { WallParams } from "@/components/wall/format";
import { WallFilterLink } from "@/components/wall/WallControls";

const BASE = "font-mono-label text-[10px] leading-none tracking-[0.06em]";
const ACTIVE = "border-b border-bone-dim/50 pb-px text-bone";
const IDLE = "text-bone-dim hover:text-bone";

const OPTIONS = [
  { value: "new", label: "最新", title: "按收录时间，新→旧" },
  { value: "likes", label: "最热", title: "按赞数，高→低" },
] as const;

/** Two states, two links: the order lives in the URL so the RSC can honour it. */
export function SortToggle({ current }: { current: WallParams }) {
  const active = current.sort === "likes" ? "likes" : "new";
  return (
    <span className="flex shrink-0 items-center gap-2" role="group" aria-label="排序">
      {OPTIONS.map((option, position) => (
        <span key={option.value} className="flex items-center gap-2">
          {position > 0 ? (
            <span aria-hidden className="font-mono-label text-[10px] leading-none text-hair">
              /
            </span>
          ) : null}
          <WallFilterLink
            filters={{ ...current, sort: option.value }}
            aria-current={active === option.value ? "true" : undefined}
            title={option.title}
            className={BASE + " " + (active === option.value ? ACTIVE : IDLE)}
          >
            {option.label}
          </WallFilterLink>
        </span>
      ))}
    </span>
  );
}
