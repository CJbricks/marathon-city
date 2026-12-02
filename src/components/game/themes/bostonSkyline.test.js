// The colonial horizon, and the proof it does not turn with the city.
//
// Denver's backdrop is the control for the long snow range. Austin's is
// the control for a ridge with the snow pushed off the top. Tokyo's is the
// control for a painted skyline that is not mountains. Flagstaff's is the
// control for the peaks. None of those themes may pick up these steeples.
// The steeples themselves are picture pixels. The view quarter never
// reaches them, which is why the tall spire stays over the same column at
// every turn. Landmarks still do not mirror.

import { describe, expect, it } from "vitest";
import { lightingAtMinutes } from "../../../lib/lighting";
import { HORIZON_Y, SCENE_W, listProps, paintBackdropPixels, paintExtendedBackdropPixels } from "../pixelScene";
import { HORIZON_TILE, LAMP_ABOVE_BASE, LAMP_XS, RIVER_BAND, SHORE_LIFT, STEEPLE_PLAN } from "./bostonSkyline";
import { themeFor } from "./index";

const noon = lightingAtMinutes(12 * 60 + 30);
const night = lightingAtMinutes(22 * 60);

function at(data, x, y) {
  const i = (y * SCENE_W + x) * 4;
  return [data[i], data[i + 1], data[i + 2]];
}

// The afternoon sky warms toward the same cream as the steeples. A spire
// is the one that stays warmer in red than in green. The sky in this band
// is the other way around, so a column of sky does not count.
function spire(rgb) {
  const [r, g, b] = rgb;
  return r > 220 && g > 200 && r > g && b > 170 && b < 230;
}

describe("Boston skyline", () => {
  const boston = paintBackdropPixels(noon, "Boston");
  const denver = paintBackdropPixels(noon, "Denver");
  const austin = paintBackdropPixels(noon, "Austin");
  const tokyo = paintBackdropPixels(noon, "Tokyo");
  const oldNorth = STEEPLE_PLAN.find((steeple) => steeple.id === "oldNorth");
  const base = HORIZON_Y - 1;
  const foot = base - SHORE_LIFT;

  it("keeps a tall spire, repeated on the next tile, in picture pixels", () => {
    const heights = STEEPLE_PLAN.map((steeple) => steeple.height);
    expect(Math.max(...heights)).toBe(oldNorth.height);
    expect(STEEPLE_PLAN.filter((steeple) => steeple.id === "oldNorth")).toHaveLength(2);
    expect(SHORE_LIFT).toBeGreaterThan(24);
    expect(themeFor("Boston").drawHorizon.length).toBe(3);
    expect(themeFor("Denver").drawHorizon).toBeUndefined();
    expect(themeFor("Austin").drawHorizon).toBeUndefined();
    const tipY = foot - oldNorth.height + 6;
    expect(spire(at(boston, oldNorth.x, tipY))).toBe(true);
    expect(spire(at(boston, oldNorth.x + HORIZON_TILE, tipY))).toBe(true);
    let beside = 0;
    for (let y = tipY; y < tipY + 16; y += 1) {
      if (spire(at(boston, oldNorth.x + 36, y))) beside += 1;
    }
    expect(beside).toBe(0);
  });

  it("paints the river above the horizon and leaves the prairie dry", () => {
    let wet = 0;
    for (let y = base - RIVER_BAND.top; y <= base - RIVER_BAND.bottom; y += 1) {
      for (let x = 80; x < 1000; x += 1) {
        const [r, g, b] = at(boston, x, y);
        if (b > r + 20 && b > 100 && g > 80) wet += 1;
      }
    }
    expect(wet).toBeGreaterThan(40);
    const water = (r, g, b) => b > r + 25 && b > 90 && g > 70;
    let under = 0;
    for (let y = 700; y < 1000; y += 1) {
      const [r, g, b] = at(boston, 640, y);
      if (water(r, g, b)) under += 1;
    }
    expect(under).toBe(0);
  });

  it("paints fall color along the bank and a soft harbor edge", () => {
    let leaves = 0;
    const leafTop = base - RIVER_BAND.top - 24;
    const leafBottom = base - RIVER_BAND.bottom + 20;
    for (let y = leafTop; y < leafBottom; y += 1) {
      for (let x = 20; x < 1200; x += 3) {
        const [r, g, b] = at(boston, x, y);
        if (r > 150 && g < 190 && b < 120 && r > b + 30) leaves += 1;
      }
    }
    expect(leaves).toBeGreaterThan(20);
    let harbor = 0;
    const bay = base - RIVER_BAND.bottom;
    for (let y = bay + 2; y <= bay + 12; y += 1) {
      for (let x = 420; x < 520; x += 1) {
        const [r, g, b] = at(boston, x, y);
        if (b >= r - 10 && b > 100 && r > 100 && r < 210) harbor += 1;
      }
    }
    expect(harbor).toBeGreaterThan(20);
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
    // Stars punch holes in the night sky, so the check is the row, not one pixel.
    let navy = 0;
    for (let x = 0; x < SCENE_W; x += 1) {
      const [r, g, b] = at(afterDark, x, 0);
      if (r === 0x25 && g === 0x2c && b === 0x45) navy += 1;
    }
    expect(navy).toBeGreaterThan(1100);
  });

  it("stays pinned, with no snow range, and landmarks still do not flip", () => {
    const caps = [];
    for (let x = 0; x < SCENE_W; x += 1) {
      let n = 0;
      for (let y = 160; y < HORIZON_Y; y += 1) {
        const [r, g, b] = at(boston, x, y);
        if (r > 250 && g > 250 && b > 250) n += 1;
      }
      if (n > 4) caps.push(x);
    }
    expect(caps.length).toBeLessThan(8);
    const tipY = foot - oldNorth.height + 6;
    expect(spire(at(boston, oldNorth.x, tipY))).toBe(true);
    const again = paintBackdropPixels(noon, "Boston");
    expect(at(again, oldNorth.x, tipY)).toEqual(at(boston, oldNorth.x, tipY));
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

  it("continues the shore past both edges of the picture", () => {
    const wide = paintExtendedBackdropPixels(noon, 0, 0, 240, 320, "Boston");
    const riverY = wide.top + base - Math.round((RIVER_BAND.top + RIVER_BAND.bottom) / 2);
    const water = (data, width, x, y) => {
      const i = (y * width + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      return b > r + 15 && b > 90 && g > 70;
    };
    let leftWet = 0;
    for (let x = 4; x < wide.left - 4; x += 1) {
      if (water(wide.data, wide.width, x, riverY)) leftWet += 1;
    }
    let rightWet = 0;
    const right0 = wide.left + SCENE_W;
    for (let x = right0 + 4; x < wide.width - 4; x += 1) {
      if (water(wide.data, wide.width, x, riverY)) rightWet += 1;
    }
    expect(leftWet).toBeGreaterThan(150);
    expect(rightWet).toBeGreaterThan(200);
    // The wrapped kingsChapel stands in the left margin. A flat copy of
    // the picture's edge would not put a spire there.
    const wrapped = foot - 150 + 6;
    const marginX = -140 - -240;
    expect(spire([
      wide.data[(wrapped + wide.top) * wide.width * 4 + marginX * 4],
      wide.data[(wrapped + wide.top) * wide.width * 4 + marginX * 4 + 1],
      wide.data[(wrapped + wide.top) * wide.width * 4 + marginX * 4 + 2],
    ])).toBe(true);
    expect(themeFor("Boston").extendHorizon.length).toBe(4);
    expect(themeFor("Denver").extendHorizon).toBeUndefined();
  });
});
