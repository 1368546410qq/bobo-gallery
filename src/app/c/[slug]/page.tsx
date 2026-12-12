import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { listCollectionWall, listPublishedCollections } from "@/lib/query";
import { BarSep, TopBar } from "@/components/site/TopBar";
import { EmptyState } from "@/components/site/EmptyState";
import { Wall } from "@/components/wall/Wall";
import { AnimatedTitle } from "@/components/site/AnimatedTitle";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ slug: string }> };

/** Non-ASCII slugs may arrive percent-encoded; compare on the decoded form. */
function decodeSlug(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const wanted = decodeSlug(slug);
  const collection = listPublishedCollections().find((entry) => entry.slug === wanted);
  if (!collection) return { title: "合集未找到" };
  return {
    title: collection.title,
    description: collection.description ?? `${collection.title}，波波陈列室的一个合集。`,
  };
}

export default async function CollectionPage({ params }: PageProps) {
  const { slug } = await params;
  const wanted = decodeSlug(slug);
  const collection = listPublishedCollections().find((entry) => entry.slug === wanted);
  if (!collection) notFound();

  const wall = listCollectionWall(wanted);

  return (
    <div className="min-h-dvh">
      <TopBar>
        <Link href="/" className="shrink-0 font-mono-label text-[10px] text-bone-dim hover:text-bone">
          ← 墙面
        </Link>
        <BarSep />
        <span className="shrink-0 font-serif text-[13px] tracking-[0.14em] text-bone"><AnimatedTitle text={collection.title} /></span>
        <BarSep />
        <span className="shrink-0 font-mono-label text-[10px] text-bone-dim">
          {wall.items.length}
          {wall.nextCursor ? "+" : ""} 件
        </span>
      </TopBar>

      {collection.description ? (
        <p className="border-b border-hair px-3 py-2 text-[11px] leading-relaxed text-bone-dim sm:px-6">
          {collection.description}
        </p>
      ) : null}

      <main className="mx-auto max-w-[1500px] px-3 pb-4 pt-3 sm:px-6 sm:pt-5">
        <Wall
          key={wanted}
          initial={wall}
          filter={{ collectionSlug: slug }}
          empty={
            <EmptyState
              title="这个合集还空着"
              note="合集里的标本还没上架，先回到整面墙看看别的吧。"
            />
          }
        />
      </main>
    </div>
  );
}
