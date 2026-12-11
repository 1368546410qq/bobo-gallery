export type Playback = { start: () => void; stop: () => void };

const PLAYBACK_LIMIT = 4;

/** Reserve before calling play(), so pending starts also count toward the cap. */
export function createPlaybackPool() {
  const eligible = new Set<Playback>();
  const active = new Set<Playback>();

  function stop(player: Playback) {
    active.delete(player);
    player.stop();
  }

  function start(player: Playback) {
    active.add(player);
    player.start();
  }

  return {
    request(player: Playback, retry = false) {
      if (active.has(player) || (!retry && eligible.has(player))) return;
      eligible.delete(player);
      eligible.add(player);
      if (active.size >= PLAYBACK_LIMIT) stop(active.values().next().value!);
      start(player);
    },
    release(player: Playback) {
      eligible.delete(player);
      if (!active.has(player)) return;
      stop(player);
      // The most recent waiting plate gets a vacated slot, but only if still eligible.
      let next: Playback | undefined;
      for (const waiting of eligible) if (!active.has(waiting)) next = waiting;
      if (next) start(next);
    },
  };
}

export function isPlaybackEligible(hovered: boolean, centered: boolean, reduced: boolean) {
  return hovered || (centered && !reduced);
}

export function viewportBandMargin(height: number) {
  // Percent rootMargins are resolved against width, including the vertical sides.
  const inset = Math.round(height * 3) / 10;
  return `-${inset}px 0px -${inset}px 0px`;
}
