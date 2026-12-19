// How Log run plays a batch of new Strava runs on the city screen.
// Game.js imports this. The numbers live here so a test can check the
// cutoff and the pause between runs without mounting the canvas.
//
// One to twenty-four new runs still build one at a time. That covers a
// normal Log run, including a week of eight runs: the skyline grows
// instead of jumping to the finished city. Twenty-five or more is a
// first history or another huge pull. Playing each of those would keep
// the map on the first mile for minutes, so that batch swaps in at once
// and the HUD says how many runs arrived.
//
// A batch of two or more also waits a short beat after each finished
// run before the next crane starts. The per-run build is the same speed
// as a single Log run. The beat is what keeps eight buildings from
// snapping together.

export const INSTANT_SWAP_RUNS = 25;
export const RUN_GAP_MS = 520;

export function shouldAnimateSync(freshCount) {
  const count = Number(freshCount) || 0;
  return count > 0 && count < INSTANT_SWAP_RUNS;
}

export function runBuildMs(miles) {
  return Math.max(1500, Number(miles) * 600);
}

export function gapAfterRunMs(index, total) {
  const count = Number(total) || 0;
  if (count <= 1) return 0;
  if (index >= count - 1) return 0;
  return RUN_GAP_MS;
}
