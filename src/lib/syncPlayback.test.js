// The city screen uses these helpers to decide whether a Strava batch
// builds one run at a time or swaps in finished. Eight runs must still
// animate. A first history of dozens must not.
import { describe, expect, it } from "vitest";
import {
  INSTANT_SWAP_RUNS,
  RUN_GAP_MS,
  gapAfterRunMs,
  runBuildMs,
  shouldAnimateSync,
} from "./syncPlayback.js";

describe("multi-run sync playback", () => {
  it("animates a normal batch, including eight runs, and swaps only a huge import", () => {
    expect(shouldAnimateSync(1)).toBe(true);
    expect(shouldAnimateSync(5)).toBe(true);
    expect(shouldAnimateSync(8)).toBe(true);
    expect(shouldAnimateSync(20)).toBe(true);
    expect(shouldAnimateSync(INSTANT_SWAP_RUNS - 1)).toBe(true);
    expect(shouldAnimateSync(INSTANT_SWAP_RUNS)).toBe(false);
    expect(shouldAnimateSync(30)).toBe(false);
    expect(shouldAnimateSync(200)).toBe(false);
    expect(shouldAnimateSync(0)).toBe(false);
  });

  it("keeps a single run at the old build speed and pauses between runs in a batch", () => {
    expect(runBuildMs(1)).toBe(1500);
    expect(runBuildMs(5)).toBe(3000);
    expect(gapAfterRunMs(0, 1)).toBe(0);
    expect(gapAfterRunMs(0, 8)).toBe(RUN_GAP_MS);
    expect(gapAfterRunMs(6, 8)).toBe(RUN_GAP_MS);
    expect(gapAfterRunMs(7, 8)).toBe(0);
    expect(RUN_GAP_MS).toBeGreaterThanOrEqual(400);
    expect(RUN_GAP_MS).toBeLessThanOrEqual(800);
  });
});
