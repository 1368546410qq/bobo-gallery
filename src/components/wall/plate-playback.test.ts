import { describe, expect, it } from "vitest";
import { createPlaybackPool, isPlaybackEligible, viewportBandMargin } from "./plate-playback";

function scenario() {
  const pool = createPlaybackPool();
  const events: string[] = [];
  const players = Array.from({ length: 6 }, (_, i) => ({
    start: () => { events.push(`start ${i}`); },
    stop: () => { events.push(`stop ${i}`); },
  }));
  return { pool, events, players };
}

describe("plate playback", () => {
  it("pauses the earliest player before admitting the fifth", () => {
    const { pool, events, players } = scenario();
    players.slice(0, 5).forEach((player) => pool.request(player));
    expect(events).toEqual(["start 0", "start 1", "start 2", "start 3", "stop 0", "start 4"]);
  });

  it("reuses a free slot without resurrecting a plate that left the band", () => {
    const { pool, events, players } = scenario();
    players.forEach((player) => pool.request(player));
    pool.release(players[1]!);
    pool.release(players[5]!);
    expect(events.slice(-2)).toEqual(["stop 5", "start 0"]);
  });

  it("does not restart an active video or change its eviction order", () => {
    const { pool, events, players } = scenario();
    players.slice(0, 4).forEach((player) => pool.request(player));
    pool.request(players[0]!, true);
    pool.request(players[4]!);
    expect(events.slice(-2)).toEqual(["stop 0", "start 4"]);
    expect(events).toHaveLength(6);
  });

  it("lets an intentional hover retry an eligible plate evicted by the cap", () => {
    const { pool, events, players } = scenario();
    players.slice(0, 5).forEach((player) => pool.request(player));
    pool.request(players[0]!);
    expect(events).toHaveLength(6);
    pool.request(players[0]!, true);
    expect(events.slice(-2)).toEqual(["stop 1", "start 0"]);
  });

  it("only plays by hover in reduced-motion mode", () => {
    expect(isPlaybackEligible(false, false, false)).toBe(false);
    expect(isPlaybackEligible(true, false, false)).toBe(true);
    expect(isPlaybackEligible(false, true, false)).toBe(true);
    expect(isPlaybackEligible(false, true, true)).toBe(false);
    expect(isPlaybackEligible(true, false, true)).toBe(true);
  });

  it("uses the viewport height for the 40% playback band", () => {
    expect(viewportBandMargin(900)).toBe("-270px 0px -270px 0px");
    expect(viewportBandMargin(1001)).toBe("-300.3px 0px -300.3px 0px");
  });
});
