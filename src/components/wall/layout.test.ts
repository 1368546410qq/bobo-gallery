import { describe, expect, it } from "vitest";
import { layoutIssue, type IssueLayout, type LayoutWork } from "./layout";

const landscape = { width: 1500, height: 1000 };
const portrait = { width: 800, height: 1000 };
const panorama = { width: 1800, height: 1000 };

function works(...shapes: { width: number; height: number; likeCount?: number }[]): LayoutWork[] {
  return shapes.map((shape, index) => ({ likeCount: 0, ...shape, createdAt: 100 - index }));
}

function expectFilled(layout: IssueLayout, columns: number, count: number) {
  expect(layout.cells).toHaveLength(count);
  expect(layout.rowSizes.every((size) => Number.isFinite(size) && size > 0)).toBe(true);
  const grid = layout.rowSizes.map(() => Array<number>(columns).fill(0));

  for (const { row, column, colSpan, rowSpan } of layout.cells) {
    expect(row).toBeGreaterThan(0);
    expect(column).toBeGreaterThan(0);
    expect(colSpan).toBeGreaterThan(0);
    expect(rowSpan).toBeGreaterThan(0);
    expect(row + rowSpan - 1).toBeLessThanOrEqual(grid.length);
    expect(column + colSpan - 1).toBeLessThanOrEqual(columns);
    for (let y = row - 1; y < row - 1 + rowSpan; y++) {
      for (let x = column - 1; x < column - 1 + colSpan; x++) grid[y]![x]!++;
    }
  }

  for (const row of grid) expect(row).toEqual(Array(columns).fill(1));
}

const cases = {
  landscapes: works(...Array(9).fill(landscape)),
  portraits: works(...Array(8).fill(portrait)),
  single: works(portrait),
  pair: works(landscape, portrait),
  panoramas: works(portrait, panorama, { ...panorama, likeCount: 4 }, landscape, landscape),
  zeroLikes: works(landscape, portrait, landscape, landscape),
  empty: [],
};

describe("layoutIssue", () => {
  it.each(Object.entries(cases))("fills every row for %s at all breakpoints and issue rotations", (_, items) => {
    for (const columns of [12, 6, 2] as const) {
      for (const issue of [0, 1, 2]) expectFilled(layoutIssue(items, issue, columns), columns, items.length);
    }
  });

  it("uses the most-liked landscape as the hero and packs regular landscapes in pairs or trios", () => {
    const items = works(landscape, landscape, { ...landscape, likeCount: 4 }, ...Array(5).fill(landscape));
    const { cells } = layoutIssue(items, 0);
    expect(cells[2]).toMatchObject({ column: 1, colSpan: 8, rowSpan: 2 });
    expect(cells[0]).toMatchObject({ colSpan: 6, rowSpan: 1 });
    expect(cells[7]).toMatchObject({ colSpan: 4, rowSpan: 1 });
  });

  it("does not spend a second hero companion if that strands a landscape", () => {
    const { cells } = layoutIssue(works(landscape, landscape, landscape, landscape), 0);
    expect(cells[0]).toMatchObject({ row: 1, colSpan: 8, rowSpan: 2 });
    expect(cells[2]).toMatchObject({ row: 3, colSpan: 6, rowSpan: 1 });
    expect(cells[3]).toMatchObject({ row: 3, colSpan: 6, rowSpan: 1 });
  });

  it("uses a taller portrait hero and gives regular portraits 4 by 2 where space allows", () => {
    const { cells } = layoutIssue(cases.portraits, 0);
    expect(cells[0]).toMatchObject({ colSpan: 5, rowSpan: 3 });
    expect(cells[3]).toMatchObject({ colSpan: 4, rowSpan: 2 });
  });

  it("breaks zero-like ties by the newest timestamp, even when the input isn't date sorted", () => {
    const items = cases.zeroLikes.map((item, index) => ({ ...item, createdAt: index === 1 ? 200 : index }));
    expect(layoutIssue(items, 0).cells[1]).toMatchObject({ colSpan: 5, rowSpan: 3 });
  });

  it("puts panoramas in their own full rows, including a most-liked panorama", () => {
    const { cells, rowSizes } = layoutIssue(cases.panoramas, 0);
    for (const index of [1, 2]) {
      expect(cells[index]).toMatchObject({ column: 1, colSpan: 12, rowSpan: 1 });
      expect(rowSizes[cells[index]!.row - 1]).toBeCloseTo(1 / 1.8);
    }
    expect(cells[2]!.row).toBe(cells[1]!.row + 1);
  });

  it("rotates left, right, and opening-banner templates without shifting distant works", () => {
    const items = cases.landscapes;
    expect(layoutIssue(items, 0).cells[0]).toMatchObject({ row: 1, column: 1, colSpan: 8 });
    expect(layoutIssue(items, 1).cells[0]).toMatchObject({ row: 1, column: 5, colSpan: 8 });
    expect(layoutIssue(items, 2).cells[1]).toMatchObject({ row: 1, column: 1, colSpan: 12 });
    expect(layoutIssue(items, 2).cells[0]!.row).toBe(2);
    expect(layoutIssue(items, 3)).toEqual(layoutIssue(items, 0));
  });

  it("can open with a nearby landscape without turning a portrait or the hero into a banner", () => {
    const { cells } = layoutIssue(works(landscape, portrait, landscape), 2);
    expect(cells[2]).toMatchObject({ row: 1, colSpan: 12, rowSpan: 1 });
    expect(cells[0]).toMatchObject({ row: 2, colSpan: 8, rowSpan: 2 });
    expect(cells[1]).toMatchObject({ row: 2, colSpan: 4, rowSpan: 2 });
  });

  it("keeps visual swaps local in mixed issues without mutating the input", () => {
    const shapes = [landscape, portrait, panorama];
    const items = Object.freeze(works(...Array.from({ length: 60 }, (_, index) => ({
      ...shapes[(index * 7 + Math.floor(index / 5)) % shapes.length]!,
      likeCount: index === 22 ? 10 : 0,
    }))).map((item) => Object.freeze(item)));
    for (const columns of [12, 6, 2] as const) {
      for (const issue of [0, 1, 2]) {
        const layout = layoutIssue(items, issue, columns);
        expectFilled(layout, columns, items.length);
        const visualOrder = layout.cells.map((cell, index) => ({ ...cell, index }))
          .sort((a, b) => a.row - b.row || a.column - b.column);
        expect(visualOrder.every(({ index }, position) => Math.abs(index - position) <= 2)).toBe(true);
      }
    }
  });

  it("handles isolated portraits and short tails without phantom cells", () => {
    expect(layoutIssue(cases.single, 0).cells[0]).toMatchObject({ colSpan: 12 });
    expectFilled(layoutIssue(works(panorama, portrait, panorama, landscape, portrait, landscape), 0), 12, 6);
  });
});
