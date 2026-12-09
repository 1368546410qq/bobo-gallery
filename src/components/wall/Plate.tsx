import type { WallItem } from "@/lib/query";
import { formatDims, formatBytes, kindChip, plateSpanStyle, specimenNo } from "./format";

export type PlateProps = {
  item: WallItem;
  /** 1-based rank of this plate in the wall, used for the accession number. */
  index: number;
  /** The first screenful loads eagerly; everything below waits for scroll. */
  eager: boolean;
  onOpen: () => void;
};

export function Plate({ item, index, eager, onOpen }: PlateProps) {
  const label = `${specimenNo(index)} · ${formatDims(item.width, item.height)} · ${formatBytes(item.bytes)}`;
  const chip = kindChip(item.kind);

  return (
    <button
      type="button"
      className="plate"
      style={plateSpanStyle(item.width, item.height)}
      onClick={onOpen}
      aria-label={`${label}，打开灯箱`}
    >
      <span
        className="plate-media"
        style={{
          aspectRatio: `${item.width} / ${item.height}`,
          backgroundImage: item.blurDataUrl ? `url("${item.blurDataUrl}")` : undefined,
        }}
      >
        {/* The grid only ever loads the derived thumb: originals would be tens of MB. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="plate-img"
          src={item.thumb}
          alt=""
          width={item.width}
          height={item.height}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          fetchPriority={eager ? "high" : "auto"}
        />
        {chip ? <span className="plate-kind">{chip}</span> : null}
        <span className="plate-label">{label}</span>
      </span>
    </button>
  );
}
