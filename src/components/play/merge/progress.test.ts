import { expect, it } from "vitest";
import { recordDiscovery, recordRound, ringKey, type Progress } from "./progress";

const empty: Progress = { rings: {}, earned: [], dailyPeriods: [] };
const stats = { highest: 7, maxChain: 5, merges: 21, drops: 50, powers: 3, largest: 1, cleared: 0 };

it("keys the discovery ring by ordered set and counts each level once", () => {
  const first = ringKey(["a", "b"]), second = ringKey(["b", "a"]);
  const progress = recordDiscovery(recordDiscovery(empty, first, 0), first, 0);
  expect(progress.rings[first]).toEqual([0]);
  expect(progress.rings[second]).toBeUndefined();
});

it("requires seven consecutive distinct daily completions, including across months", () => {
  const daily = (progress: Progress, period: string) => recordRound(progress, stats, "daily", 8, 2000, period);
  const before = ["2026-11-26", "2026-11-27", "2026-11-28", "2026-11-30", "2026-12-01", "2026-12-02",
    "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-05"].reduce(daily, empty);
  expect(before.earned).not.toContain("dailyWeek");
  expect(recordRound(before, stats, "classic", 8, 2000, "2026-12-06").earned).not.toContain("dailyWeek");
  expect(recordRound(before, stats, "zen", 8, 2000, "2026-12-06").earned).not.toContain("dailyWeek");
  expect(recordRound(before, { ...stats, drops: 0 }, "daily", 8, 0, "2026-12-06").earned).not.toContain("dailyWeek");
  expect(daily(before, "2026-12-06").earned).toContain("dailyWeek");
});

it("records result achievements by stats and mode without duplicate awards", () => {
  const daily = recordRound(empty, stats, "daily", 8, 3000, "2026-12-14");
  expect(daily.earned).toHaveLength(7);
  expect(daily.earned).not.toContain("zenClear");
  expect(daily.earned).not.toContain("noPowerScore");
  expect(daily.earned).toContain("chainFive");
  const zen = recordRound(daily, { ...stats, cleared: 2, powers: 0 }, "zen", 8, 3000);
  expect(zen.earned).toHaveLength(8);
  expect(zen.earned).toContain("zenClear");
  expect(zen.earned).not.toContain("noPowerScore");
  const classic = (maxChain: number, score: number) => recordRound(empty, { ...stats, maxChain, powers: 0 }, "classic", 8, score);
  expect(classic(4, 2999).earned).not.toContain("chainFive");
  expect(classic(4, 2999).earned).not.toContain("noPowerScore");
  expect(classic(5, 3000).earned).toContain("noPowerScore");
});
