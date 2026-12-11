export type LayoutWork = { width: number; height: number; likeCount: number; createdAt: number };
export type IssueColumns = 2 | 6 | 12;

type Cell = { column: number; row: number; colSpan: number; rowSpan: number };
type Work = { index: number; aspect: number; portrait: boolean; wide: boolean; hero: boolean };
type Placement = { work: Work; cell: Cell };

export type IssueLayout = {
  /** One entry per input work, in input order. Grid lines are 1-based. */
  cells: Cell[];
  /** Each grid row's height as a fraction of the issue's width. */
  rowSizes: number[];
};

function place(work: Work, column: number, colSpan: number, rowSpan = 1, row = 1): Placement {
  return { work, cell: { column, row, colSpan, rowSpan } };
}

function ordinaryBand(works: Work[], columns: IssueColumns): Placement[] {
  const portraits = works.filter((work) => work.portrait);
  const rowSpan = portraits.length ? 2 : 1;

  if (columns === 12 && works.length > 1 && portraits.length === 1) {
    // The portrait fills four columns, leaving landscape-shaped cells beside it.
    const portraitOnLeft = works[0]!.portrait;
    const portraitCell = place(portraits[0]!, portraitOnLeft ? 1 : 9, 4, 2);
    const landscapes = works.filter((work) => !work.portrait);
    return [portraitCell, ...landscapes.map((work, index) =>
      place(work, portraitOnLeft ? 5 : 1, 8, 2 / landscapes.length, index + 1),
    )];
  }

  const width = columns / works.length;
  return works.map((work, index) => place(work, 1 + width * index, width, rowSpan));
}

function heroBand(works: Work[], columns: 6 | 12, heroOnRight: boolean): Placement[] {
  const hero = works.find((work) => work.hero)!;
  const companions = works.filter((work) => !work.hero);
  const heroRows = columns === 12 && hero.portrait ? 3 : 2;
  if (!companions.length) return [place(hero, 1, columns, heroRows)];

  const heroWidth = columns === 12 ? (hero.portrait ? 5 : 8) : (hero.portrait ? 3 : 4);
  const sideWidth = columns - heroWidth;
  const sideStart = heroOnRight ? 1 : heroWidth + 1;
  const main = place(hero, heroOnRight ? sideWidth + 1 : 1, heroWidth, heroRows);
  if (companions.length === 1) return [main, place(companions[0]!, sideStart, sideWidth, heroRows)];

  // Only a 12-column band can have two companions.
  const first = companions[0]!;
  const second = companions[1]!;
  if (first.portrait && second.portrait) {
    return [main, place(first, sideStart, 4, heroRows), place(second, sideStart + 4, sideWidth - 4, heroRows)];
  }
  const firstRows = heroRows === 3 && (first.portrait || !second.portrait) ? 2 : 1;
  return [main, place(first, sideStart, sideWidth, firstRows),
    place(second, sideStart, sideWidth, heroRows - firstRows, firstRows + 1)];
}

function heroIndex(items: readonly LayoutWork[]): number {
  let best = 0;
  for (let index = 1; index < items.length; index++) {
    const work = items[index]!;
    const current = items[best]!;
    if (work.likeCount > current.likeCount ||
        (work.likeCount === current.likeCount && work.createdAt > current.createdAt)) best = index;
  }
  return best;
}

export function layoutIssue(items: readonly LayoutWork[], issueIndex: number, columns: IssueColumns = 12): IssueLayout {
  const hero = heroIndex(items);
  const works = items.map((item, index): Work => {
    const ratio = item.width / item.height;
    const aspect = Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
    return { index, aspect, portrait: aspect <= 0.8, wide: aspect >= 1.8, hero: index === hero };
  });
  const cells: Cell[] = [];
  const rowSizes: number[] = [];
  const template = issueIndex % 3;

  // Every band is a filled rectangle. Explicit lines prevent later works from
  // being pulled ahead into earlier rows as they could be with dense packing.
  function addBand(band: Placement[]) {
    const rowCount = Math.max(...band.map(({ cell }) => cell.row + cell.rowSpan - 1));
    let weightSum = 0;
    let logHeight = 0;
    for (const { work, cell } of band) {
      cells[work.index] = { ...cell, row: cell.row + rowSizes.length };
      const weight = work.hero ? 3 : work.portrait ? 2 : 1;
      const naturalHeight = cell.colSpan / columns / work.aspect / cell.rowSpan;
      logHeight += Math.log(naturalHeight) * weight;
      weightSum += weight;
    }
    // A weighted geometric mean balances crop in both directions while giving
    // the focal work and portraits more influence over the band's proportions.
    const rowSize = Math.max(0.025, Math.min(2, Math.exp(logHeight / weightSum)));
    for (let row = 0; row < rowCount; row++) rowSizes.push(rowSize);
  }

  function addOrdinary(works: Work[], start: number, end: number) {
    while (start < end) {
      const remaining = end - start;
      // Four remaining works look better as two balanced rows than a trio and orphan.
      let count = Math.min(remaining, columns === 12 && remaining !== 4 ? 3 : 2);
      if (columns === 12 && count === 3 && !works[start]!.portrait &&
          !works[start + 1]!.portrait && works[start + 2]!.portrait) count = 2;
      addBand(ordinaryBand(works.slice(start, start + count), columns));
      start += count;
    }
  }

  function addRun(run: Work[]) {
    const heroAt = run.findIndex((work) => work.hero);
    if (heroAt < 0) {
      addOrdinary(run, 0, run.length);
      return;
    }
    if (columns === 2) {
      addOrdinary(run, 0, heroAt);
      addBand([place(run[heroAt]!, 1, columns)]);
      addOrdinary(run, heroAt + 1, run.length);
      return;
    }

    // Borrow from immediately before the hero at the end of a run or to avoid
    // an orphan at its start. Otherwise take the next work as its companion.
    const heroWork = run[heroAt]!;
    const start = heroAt === 1 || heroAt === run.length - 1 ? Math.max(0, heroAt - 1) : heroAt;
    let end = Math.min(run.length, start + 2);
    // Leave a usable pair rather than pulling one of its works into the hero band.
    if (columns === 12 && end < run.length && run.length - end !== 2 &&
        (heroWork.portrait || (!run[end]!.portrait && run.slice(start, end).every((work) => !work.portrait)))) end++;
    addOrdinary(run, 0, start);
    addBand(heroBand(run.slice(start, end), columns, template === 1));
    addOrdinary(run, end, run.length);
  }

  // An opening banner only borrows from the first three works. A portrait or a
  // non-wide hero keeps its own proportions when there is no suitable opener.
  if (columns === 12 && template === 2 && works.length > 2 && !works[0]!.wide) {
    const opening = works.slice(0, 3);
    const banner = opening.find((work) => work.wide) ?? opening.find((work) => !work.portrait && !work.hero);
    if (banner) {
      addBand([place(banner, 1, columns)]);
      works.splice(works.indexOf(banner), 1);
    }
  }

  let start = 0;
  for (let index = 0; index < works.length; index++) {
    const work = works[index]!;
    if (!work.wide) continue;
    addRun(works.slice(start, index));
    addBand([place(work, 1, columns)]);
    start = index + 1;
  }
  addRun(works.slice(start));
  return { cells, rowSizes };
}
