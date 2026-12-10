"use client";

/** Muted paper colours: bright stickers would fight the artwork's own palette. */
const PAPERS = ["#c8452f", "#7d8b6a", "#b08a5a", "#6b7f96", "#a87c94"];

function seedOf(slug: string): number {
  let hash = 0;
  for (let i = 0; i < slug.length; i += 1) hash = (hash * 31 + slug.charCodeAt(i)) % 100000;
  return hash;
}

/** Deterministic tilt per tag, so the wall never re-shuffles between renders. */
export function StickerTags({ tags }: { tags: { name: string; slug: string }[] }) {
  if (tags.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {tags.map((tag) => {
        const seed = seedOf(tag.slug);
        const angle = ((seed % 9) - 4) * 0.9;
        const paper = PAPERS[seed % PAPERS.length]!;
        return (
          <li key={tag.slug}>
            <a
              href={`/?tag=${encodeURIComponent(tag.slug)}`}
              className="sticker"
              style={{
                transform: `rotate(${angle.toFixed(2)}deg)`,
                borderColor: `${paper}66`,
                background: `${paper}1f`,
                color: paper,
              }}
            >
              #{tag.name}
            </a>
          </li>
        );
      })}
    </ul>
  );
}
