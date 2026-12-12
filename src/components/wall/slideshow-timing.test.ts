import { describe, expect, it } from "vitest";
import { slideDuration } from "./slideshow-timing";

describe("opening exhibition timing", () => {
  it("holds stills for six seconds", () => expect(slideDuration(false, 8000, 3000)).toBe(6000));
  it("uses the actual media duration and bounds it to four to fifteen seconds", () => {
    expect(slideDuration(true, 6000, 8600)).toBe(8600);
    expect(slideDuration(true, 1000)).toBe(4000);
    expect(slideDuration(true, 21000)).toBe(15000);
    expect(slideDuration(true, null, Infinity)).toBe(6000);
  });
});
