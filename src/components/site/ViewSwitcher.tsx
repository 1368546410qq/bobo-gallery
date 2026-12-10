import Link from "next/link";
import { wallHref, type WallMode, type WallParams } from "@/components/wall/format";

const MODES: { mode: WallMode; glyph: string; label: string }[] = [
  { mode: "focus", glyph: "▣", label: "展柜" },
  { mode: "coverflow", glyph: "▤", label: "长廊" },
  { mode: "polaroid", glyph: "▦", label: "拍立得" },
];

/** Three surfaces over the same wall: links, so the choice survives a refresh and sharing. */
export function ViewSwitcher({ current }: { current: WallParams }) {
  return (
    <div role="group" aria-label="切换展示方式" className="flex shrink-0 items-center gap-1">
      {MODES.map((entry) => {
        const active = (current.mode ?? "focus") === entry.mode;
        return (
          <Link
            key={entry.mode}
            href={wallHref({ ...current, mode: entry.mode })}
            aria-current={active ? "true" : undefined}
            title={entry.label}
            aria-label={entry.label}
            className={`px-1.5 py-0.5 font-mono-label text-[11px] leading-none ${
              active ? "text-bone" : "text-bone-dim/60 hover:text-bone"
            }`}
          >
            {entry.glyph}
          </Link>
        );
      })}
    </div>
  );
}
