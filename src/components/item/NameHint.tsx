import Link from "next/link";

/**
 * An unnamed browser gets a door, not an error: every social write needs a name first,
 * and the finger that just tapped a heart should land on the way to get one.
 */
export function NameHint({ message }: { message?: string }) {
  return (
    <p className="font-mono-label text-[10px] leading-relaxed text-bone-dim">
      {message ?? "先回首页给自己起个名字，才能点赞、评论和打标签"}
      {" · "}
      <Link href="/" className="border-b border-bone-dim/40 pb-px text-bone hover:border-bone">
        去起个名字 →
      </Link>
    </p>
  );
}
