import { expect, it } from "vitest";
import { createChain, makeDraw } from "./mechanics";

it("caps identical draws and guarantees a level one after the drought threshold", () => {
  const draw = makeDraw(8, () => 0.99);
  expect(Array.from({ length: 10 }, draw)).toEqual([4, 4, 4, 0, 4, 4, 4, 0, 4, 4]);
  const ones = makeDraw(8, () => 0);
  expect(Array.from({ length: 5 }, ones)).toEqual([0, 0, 0, 1, 0]);
});

it("keeps both draw limits when repeats and misses interleave", () => {
  const samples = [0, 0, 0, 0, 0.8, 0.6, 0.6, 0, 0, 0];
  let index = 0;
  const draw = makeDraw(8, () => samples[index++ % samples.length]);
  const draws = Array.from({ length: 250 }, draw);
  for (let i = 3; i < draws.length; i++) {
    const window = draws.slice(i - 3, i + 1);
    expect(window).toContain(0);
    expect(window.every((level) => level === window[0])).toBe(false);
  }
});

it("caps the multiplier, remembers the longest chain and resets on time or settling", () => {
  const chain = createChain();
  expect([0, 1, 2, 3, 4, 5].map(chain.push)).toEqual([1, 1.5, 2, 2.5, 3, 3]);
  chain.expire(6.5, false);
  expect(chain.size).toBe(0);
  expect(chain.push(7)).toBe(1);
  chain.expire(7.1, true);
  expect(chain.push(7.2)).toBe(1);
  expect(chain.max).toBe(6);
});
