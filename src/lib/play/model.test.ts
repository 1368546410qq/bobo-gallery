import { describe, expect, it } from "vitest";
import { TEST_PICKER } from "./catalog";
import { clampCrop, decodeSet, DEFAULT_CROP, encodeSet, fitsPicker, type PlaySet } from "./share";
import { validScore } from "./scoring";

const pick = (id: string) => ({ id, crop: { ...DEFAULT_CROP } });

describe("play sets", () => {
  it("round-trips order, holes, named slots and crops in a URL-safe code", () => {
    const set: PlaySet = { game: "merge", slots: [pick("itm_b"), null, { id: "itm_a", crop: { x: 0.123, y: 0.789, zoom: 2.375 } }], extras: { extra: pick("itm_c") } };
    const code = encodeSet(set);
    expect(code).toMatch(/^[\w-]+$/);
    expect(decodeSet(code)).toEqual(set);
    expect(encodeSet({ ...set, slots: [...set.slots, null] })).toBe(code);
    expect(fitsPicker(set, TEST_PICKER)).toBe(true);
    expect(fitsPicker({ ...set, extras: { extra: pick("itm_b") } }, TEST_PICKER)).toBe(false);
  });

  it("rejects malformed, oversized and out-of-range inputs", () => {
    for (const code of ["!", "a".repeat(2049), btoa("[2,0,[],[]]"), btoa('[1,0,[["x",0,0,4001]],[]]')]) {
      expect(decodeSet(code)).toBeNull();
    }
  });

  it("keeps the circular crop inside the source", () => {
    expect(clampCrop({ x: 0, y: 1, zoom: 1 }, 800, 400)).toEqual({ x: 0.25, y: 0.5, zoom: 1 });
  });
});

describe("score plausibility", () => {
  it("uses milliseconds and enforces both rate and absolute limits", () => {
    expect(validScore("g1-test", 5, 250)).toBe(true);
    expect(validScore("g1-test", 5, 249)).toBe(false);
    expect(validScore("g1-test", 101, 10_000)).toBe(false);
    expect(validScore("ninja-timed", 9_000, 60_000)).toBe(true);
    expect(validScore("ninja-timed", 0, 60_001)).toBe(false);
  });

  it("rejects unknown modes, non-integers and invalid duration", () => {
    for (const [mode, score, ms] of [["nope", 1, 1000], ["toString", 0, 1000], ["merge", -1, 1000], ["merge", 1.1, 1000], ["merge", 1, 0], ["merge", "1", 1000]]) {
      expect(validScore(mode, score, ms)).toBe(false);
    }
  });

  it("accepts sustained combo scores while rejecting impossible bursts and daily time overruns", () => {
    expect(validScore("merge", 450, 600)).toBe(true);
    expect(validScore("merge", 300_001, 600_000)).toBe(false);
    expect(validScore("merge-daily", 12_000, 1_000)).toBe(false);
    expect(validScore("ninja-arcade", 14_000, 60_000)).toBe(true);
    expect(validScore("ninja-daily", 100, 60_001)).toBe(false);
    expect(validScore("runner-endless", 1_450, 3_000)).toBe(true);
    expect(validScore("runner-daily", 5_000, 1_000)).toBe(false);
  });
});
