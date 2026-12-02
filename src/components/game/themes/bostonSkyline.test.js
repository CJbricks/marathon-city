// The colonial horizon, and the proof it does not turn with the city.
//
// The steeples are churches on the far bank, not even white spikes.
// The water's ripple divides the tile, so a column one tile over is the
// same blue. The view quarter never reaches this picture. Landmarks
// still do not mirror.

import { describe, expect, it } from "vitest";
import { lightingAtMinutes } from "../../../lib/lighting";
import { HORIZON_Y, SCENE_W, listProps, paintBackdropPixels, paintExtendedBackdropPixels } from "../pixelScene";
import { HORIZON_TILE, LAMP_ABOVE_BASE, LAMP_XS, RIVER_BAND, SHORE_LIFT, TILE_STEEPLES } from "./bostonSkyline";
import { themeFor } from "./index";

const noon = lightingAtMinutes(12 * 60 + 30);
const night = lightingAtMinutes(22 * 60);

function at(data, x, y, width = SCENE_W) {
  const i = (y * width + x) * 4;
  return [data[i], data[i + 1], data[i + 2]];
}

function spire(rgb) {
  const [r, g, b] = rgb;
  return r > 210 && g > 180 && r >= g - 10 && b > 150 && b < 230;
}

function brick(rgb) {
  const [r, g, b] = rgb;
  return r > 90 && r > g + 20 && r > b + 20 && g < 140;
}

function leaf(rgb) {
  const [r, g, b] = rgb;
  return r > 140 && r > b + 30 && g < 220 && b < 140;
}

function water(rgb) {
  const [r, g, b] = rgb;
  return b > r + 10 && b > 90 && g > 70 && b >= g - 10;
}

describe("Boston skyline", () => {
  const boston = paintBackdropPixels(noon, "Boston");
  const denver = paintBackdropPixels(noon, "Denver");
  const austin = paintBackdropPixels(noon, "Austin");
  const tokyo = paintBackdropPixels(noon, "Tokyo");
  const base = HORIZON_Y - 1;
  const foot = base - SHORE_LIFT;
  const oldNorth = TILE_STEEPLES.find((steeple) => steeple.id === "oldNorth");

  it("builds short churches at uneven spacing, brick under a spire", () => {
    const heights = TILE_STEEPLES.map((steeple) => steeple.height);
    expect(Math.max(...heights)).toBe(oldNorth.height);
    expect(Math.max(...heights)).toBeLessThan(110);
    expect(new Set(heights).size).toBeGreaterThan(1);
    const gaps = TILE_STEEPLES.slice(1).map((steeple, i) => steeple.x - TILE_STEEPLES[i].x);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(30);
    expect(themeFor("Boston").drawHorizon.length).toBe(3);
    expect(themeFor("Denver").drawHorizon).toBeUndefined();
    const stand = foot - 8;
    // Above the canopy. The trees sit in front of the tower's lower courses.
    expect(brick(at(boston, oldNorth.x, stand - 32))).toBe(true);
    expect(brick(at(boston, oldNorth.x + oldNorth.half - 1, stand - 32))).toBe(true);
    let ivory = 0;
    for (let y = stand - oldNorth.height; y < stand - oldNorth.height + 24; y += 1) {
      if (spire(at(boston, oldNorth.x, y))) ivory += 1;
    }
    expect(ivory).toBeGreaterThan(4);
    expect(spire(at(boston, oldNorth.x + oldNorth.half + 6, stand - oldNorth.height + 8))).toBe(false);
  });

  it("paints a continuous river above the ground and keeps the prairie dry", () => {
    const y = base - Math.round((RIVER_BAND.top + RIVER_BAND.bottom) / 2);
    expect(water(at(boston, 24, y))).toBe(true);
    for (let x = 8; x < 80; x += 1) {
      expect(at(boston, x, y)).toEqual(at(boston, x + HORIZON_TILE, y));
    }
    const dry = (rgb) => {
      const [r, g, b] = rgb;
      return b > r + 25 && b > 90 && g > 70;
    };
    let under = 0;
    for (let row = 700; row < 1000; row += 1) {
      if (dry(at(boston, 640, row))) under += 1;
    }
    expect(under).toBe(0);
  });

  it("grows fall canopies along the bank", () => {
    let leaves = 0;
    for (let y = foot - 40; y < foot + 36; y += 1) {
      for (let x = 16; x < 1200; x += 2) {
        if (leaf(at(boston, x, y))) leaves += 1;
      }
    }
    expect(leaves).toBeGreaterThan(800);
  });

  it("uses the fall sky by day and lights the gas lamps only at night", () => {
    expect(at(boston, 10, 0)).toEqual([0x7e, 0x9e, 0xbe]);
    expect(at(denver, 10, 0)).toEqual([0x5b, 0x8f, 0xd6]);
    expect(at(austin, 10, 0)).toEqual([0x8e, 0xc8, 0xee]);
    expect(at(tokyo, 10, 0)).toEqual([0x7e, 0xb0, 0xdc]);
    const lamps = (data) => {
      let n = 0;
      const lampY = base - LAMP_ABOVE_BASE;
      for (const x of LAMP_XS) {
        for (let y = lampY - 6; y <= lampY; y += 1) {
          const [r, g, b] = at(data, x, y);
          if (r > 240 && g > 170 && g < 230 && b > 90 && b < 180) n += 1;
        }
      }
      return n;
    };
    expect(lamps(boston)).toBe(0);
    const afterDark = paintBackdropPixels(night, "Boston");
    expect(lamps(afterDark)).toBeGreaterThan(8);
    let navy = 0;
    for (let x = 0; x < SCENE_W; x += 1) {
      const [r, g, b] = at(afterDark, x, 0);
      if (r === 0x25 && g === 0x2c && b === 0x45) navy += 1;
    }
    expect(navy).toBeGreaterThan(1100);
  });

  it("stays pinned, and landmarks still do not flip", () => {
    const again = paintBackdropPixels(noon, "Boston");
    const y = base - 30;
    expect(at(again, 40, y)).toEqual(at(boston, 40, y));
    for (const quarter of [0, 1, 2, 3]) {
      const props = listProps({
        viewQuarter: quarter,
        buildings: [
          { id: 1, type: "rowhouse", x: 4, y: 4, status: "complete", targetStories: 3, storiesBuilt: 3, variant: 1 },
        ],
        landmarks: [
          { key: "courthouse", x: 6, y: 6 },
          { key: "fenwayPark", x: 8, y: 8 },
          { key: "boylstonFinish", x: 9, y: 7 },
        ],
        parks: [{ name: "Cheesman Park", x: 3, y: 5 }],
        sideQuests: [{ name: "Coors Field", x: 2, y: 2 }],
      });
      expect(props.find((prop) => prop.id.startsWith("b:")).mirror).toBe(quarter % 2 === 1);
      expect(props.filter((prop) => !prop.id.startsWith("b:")).every((prop) => prop.mirror === false)).toBe(true);
    }
  });

  it("continues the same water past both edges of the picture", () => {
    const wide = paintExtendedBackdropPixels(noon, 0, 0, 240, 320, "Boston");
    const y = wide.top + base - Math.round((RIVER_BAND.top + RIVER_BAND.bottom) / 2);
    let leftWet = 0;
    for (let x = 4; x < wide.left - 4; x += 1) {
      if (water(at(wide.data, x, y, wide.width))) leftWet += 1;
    }
    let rightWet = 0;
    const right0 = wide.left + SCENE_W;
    for (let x = right0 + 4; x < wide.width - 4; x += 1) {
      if (water(at(wide.data, x, y, wide.width))) rightWet += 1;
    }
    expect(leftWet).toBeGreaterThan(150);
    expect(rightWet).toBeGreaterThan(200);
    // One tile over, including through the left margin, is the same ripple.
    const sceneX = -40;
    const here = at(wide.data, wide.left + sceneX, y, wide.width);
    const across = at(wide.data, wide.left + sceneX + HORIZON_TILE, y, wide.width);
    expect(here).toEqual(across);
    expect(themeFor("Boston").extendHorizon.length).toBe(4);
    expect(themeFor("Denver").extendHorizon).toBeUndefined();
  });

  it("fills the sky above a tall phone, and leaves Denver's sky flat", () => {
    const bostonWide = paintExtendedBackdropPixels(noon, 600, 0, 20, 20, "Boston");
    const denverWide = paintExtendedBackdropPixels(noon, 600, 0, 20, 20, "Denver");
    const high = at(bostonWide.data, 8, 4, bostonWide.width);
    const low = at(bostonWide.data, 8, 520, bostonWide.width);
    expect(high[2]).toBeLessThan(low[2]);
    let highlight = 0;
    let belly = 0;
    for (let y = 30; y < 220; y += 1) {
      for (let x = 0; x < bostonWide.width; x += 4) {
        const [r, g, b] = at(bostonWide.data, x, y, bostonWide.width);
        if (r > 220 && g > 210 && b > 180) highlight += 1;
        if (r > 100 && r < 170 && g > 110 && b > r + 8 && b < 190) belly += 1;
      }
    }
    expect(highlight).toBeGreaterThan(15);
    expect(belly).toBeGreaterThan(15);
    const left = at(denverWide.data, 12, 40, denverWide.width);
    const right = at(denverWide.data, denverWide.width - 12, 40, denverWide.width);
    expect(left).toEqual(right);
    const nightWide = paintExtendedBackdropPixels(night, 600, 0, 20, 20, "Boston");
    let stars = 0;
    for (let y = 8; y < 80; y += 1) {
      for (let x = 0; x < nightWide.width; x += 1) {
        const [r, g, b] = at(nightWide.data, x, y, nightWide.width);
        if (r > 220 && g > 210 && b > 180) stars += 1;
      }
    }
    expect(stars).toBeGreaterThan(4);
    let brightCloud = 0;
    for (let y = 30; y < 220; y += 2) {
      for (let x = 0; x < nightWide.width; x += 6) {
        const [r] = at(nightWide.data, x, y, nightWide.width);
        if (r > 160) brightCloud += 1;
      }
    }
    expect(brightCloud).toBeLessThan(40);
  });
});
