import { Featured } from "../Featured";
import { OpeningExhibition } from "../OpeningExhibition";
import { Issue } from "../Issue";
import { useWall } from "../wall-context";
import type { WallItem } from "@/lib/query";

const EAGER_PLATES = 8;

export type IssueGroup = { key: string; title: string; entries: { item: WallItem; index: number }[] };

const issueId = (key: string): string => `issue-${key}`;

/** Archive dates are Beijing time, matching formatDate, so grouping never shifts by host TZ. */
export function groupByMonth(items: readonly WallItem[], offset: number): IssueGroup[] {
  const groups: IssueGroup[] = [];
  const seenMonths = new Set<string>();
  for (let position = 0; position < items.length; position += 1) {
    const item = items[position]!;
    const date = new Date(item.createdAt + 8 * 3600 * 1000);
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    const key = `${year}-${String(month).padStart(2, "0")}`;
    const title = `${year} 年 ${month} 月`;
    const index = offset + position + 1;
    const last = groups.at(-1);
    if (last?.title === title) {
      last.entries.push({ item, index });
    } else {
      // Ranked walls can return to a month after a different one.
      groups.push({ key: seenMonths.has(key) ? `${key}-${index}` : key, title, entries: [{ item, index }] });
      seenMonths.add(key);
    }
  }
  return groups;
}


export function IssuesMode() {
  const { loadedItems, coverIds, activeCoverId, setActiveCoverId, openIndex, setOpenIndex, toggleLike } = useWall();
  const covers = loadedItems.slice(0, coverIds.length);
  const groups = groupByMonth(loadedItems.slice(covers.length), covers.length);

  return (
    <>
      {covers.length > 1 ? (
        <OpeningExhibition covers={covers} activeId={activeCoverId} onSelect={setActiveCoverId}
          onOpen={setOpenIndex} lightboxOpen={openIndex !== null} />
      ) : covers[0] ? <Featured item={covers[0]} onOpen={() => setOpenIndex(0)} /> : null}
      {groups.map((group, issueIndex) => (
        <Issue
          key={group.key}
          id={issueId(group.key)}
          issueIndex={issueIndex}
          title={group.title}
          note={`${group.entries.length} 件`}
          entries={group.entries}
          eagerUntil={EAGER_PLATES}
          onOpen={setOpenIndex}
          onLike={toggleLike}
        />
      ))}
    </>
  );
}
