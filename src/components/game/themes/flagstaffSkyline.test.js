// The volcanic horizon, and the cabin in front of it.
//
// Denver's backdrop is the control for the long snow range. Austin's is
// the control for a ridge with the snow pushed off the top. Tokyo's is the
// control for a painted skyline that is not mountains. None of those themes
// may pick up these peaks. The peaks themselves are picture pixels. The
// view quarter never reaches them, which is why Humphreys stays over the
// same column at every turn. Landmarks still do not mirror.

import { describe, expect, it } from "vitest";
import { lightingAtMinutes } from "../../../lib/lighting";
import { HORIZON_Y, SCENE_W, listProps, paintBackdropPixels, paintExtendedBackdropPixels, paintPropPixels } from "../pixelScene";
import { PEAK_PLAN } from "./flagstaffSkyline";
import { themeFor } from "./index";

const noon = lightingAtMinutes(12 * 60 + 30);
const night = lightingAtMinutes(22 * 60);

function at(data, x, y) {
  const i = (y * SCENE_W + x) * 4;
  return [data[i], data[i + 1], data[i + 2]];
}

function snowCols(data) {
  const cols = [];
  for (let x = 0; x < SCENE_W; x += 1) {
    let n = 0;
    for (let y = 160; y < HORIZON_Y; y += 1) {
      const [r, g, b] = at(data, x, y);
      if (r > 250 && g > 250 && b > 250) n += 1;
    }
    if (n > 4) cols.push(x);
  }
  return cols;
}

describe("Flagstaff skyline", () => {
  const flagstaff = paintBackdropPixels(noon, "Flagstaff");
  const denver = paintBackdropPixels(noon, "Denver");
  const austin = paintBackdropPixels(noon, "Austin");
  const tokyo = paintBackdropPixels(noon, "Tokyo");
  const humphreys = PEAK_PLAN.find((peak) => peak.id === "humphreys");
  const agassiz = PEAK_PLAN.find((peak) => peak.id === "agassiz");
  const elden = PEAK_PLAN.find((peak) => peak.id === "elden");

  it("clusters Humphreys and Agassiz, and keeps Elden lower and forested", () => {
    expect(humphreys.snow).toBeGreaterThan(0);
    expect(agassiz.snow).toBeGreaterThan(0);
    expect(elden.snow).toBe(0);
    expect(elden.forest).toBe(true);
    expect(elden.lookout).toBe(true);
    expect(Math.abs(humphreys.x - agassiz.x)).toBeLessThan(120);
    expect(elden.height).toBeLessThan(humphreys.height - 40);
    expect(Math.abs(elden.x - humphreys.x)).toBeGreaterThan(300);
  });

  it("puts small snowcaps on the pair and leaves Denver's long range alone", () => {
    const caps = snowCols(flagstaff);
    const range = snowCols(denver);
    expect(caps.length).toBeGreaterThan(10);
    expect(caps[caps.length - 1] - caps[0]).toBeLessThan(220);
    expect(caps[caps.length - 1] - caps[0]).toBeGreaterThan(40);
    expect(range[range.length - 1] - range[0]).toBeGreaterThan(400);
    expect(snowCols(austin)).toEqual([]);
    expect(snowCols(tokyo)).toEqual([]);
    const nearPeak = (x) => Math.abs(x - humphreys.x) < 80 || Math.abs(x - agassiz.x) < 80;
    expect(caps.every(nearPeak)).toBe(true);
    const gap = caps.some((x, i) => i > 0 && x - caps[i - 1] > 8);
    expect(gap).toBe(true);
  });

  it("paints volcanic rock, a green shoulder, and a ponderosa band", () => {
    const base = HORIZON_Y - 1;
    const rockY = base - humphreys.height + humphreys.snow + 24;
    // Charcoal, not the old terracotta. The channels stay close, and none
    // of them is the bright red the sandstone buildings use.
    const [rr, rg, rb] = at(flagstaff, humphreys.x, rockY);
    expect(rr).toBeLessThan(110);
    expect(rg).toBeLessThan(110);
    expect(rb).toBeLessThan(120);
    expect(Math.abs(rr - rg)).toBeLessThan(30);
    expect(rr).toBeLessThan(rb + 40);
    const forestY = base - elden.height + 16;
    const [fr, fg, fb] = at(flagstaff, elden.x, forestY);
    expect(fg).toBeGreaterThan(fr);
    expect(fg).toBeGreaterThan(fb);
    let pines = 0;
    for (let y = HORIZON_Y - 36; y < HORIZON_Y; y += 1) {
      for (let x = 0; x < SCENE_W; x += 8) {
        const [r, g, b] = at(flagstaff, x, y);
        if (g > r + 8 && g > b && g > 40) pines += 1;
      }
    }
    expect(pines).toBeGreaterThan(80);
    const lookY = base - elden.height - 10;
    const [lr, lg, lb] = at(flagstaff, elden.x, lookY);
    expect(lr).toBeGreaterThan(80);
    expect(lg).toBeGreaterThan(40);
    expect(lr).toBeGreaterThan(lb);
    expect(lr).toBeLessThan(250);
  });

  it("uses a dark-sky navy with stars, and warms the town lights only at night", () => {
    // A star can land on any one pixel. The row is the sky color, with a
    // few holes, which is what a dark sky looks like.
    const rowCount = (data, rgb) => {
      let n = 0;
      for (let x = 0; x < SCENE_W; x += 1) {
        const c = at(data, x, 0);
        if (c[0] === rgb[0] && c[1] === rgb[1] && c[2] === rgb[2]) n += 1;
      }
      return n;
    };
    expect(rowCount(flagstaff, [0x1a, 0x2c, 0x4a])).toBeGreaterThan(1200);
    expect(at(denver, 10, 0)).toEqual([0x5b, 0x8f, 0xd6]);
    expect(at(austin, 10, 0)).toEqual([0x8e, 0xc8, 0xee]);
    expect(at(tokyo, 10, 0)).toEqual([0x7e, 0xb0, 0xdc]);
    expect(themeFor("Denver").drawHorizon).toBeUndefined();
    expect(themeFor("Austin").drawHorizon).toBeUndefined();
    const stars = (data) => {
      let n = 0;
      for (let y = 0; y < 150; y += 1) {
        for (let x = 0; x < SCENE_W; x += 1) {
          const [r, g, b] = at(data, x, y);
          if (r > 200 && g > 200 && b > 180 && b < 250) n += 1;
        }
      }
      return n;
    };
    expect(stars(flagstaff)).toBeGreaterThan(12);
    const afterDark = paintBackdropPixels(night, "Flagstaff");
    expect(rowCount(afterDark, [0x0c, 0x14, 0x22])).toBeGreaterThan(1100);
    expect(stars(afterDark)).toBeGreaterThan(stars(flagstaff));
    const amber = (data) => {
      let n = 0;
      for (let y = HORIZON_Y - 40; y < HORIZON_Y; y += 1) {
        for (let x = 0; x < SCENE_W; x += 1) {
          const [r, g, b] = at(data, x, y);
          if (r > 220 && g > 140 && g < 200 && b < 80) n += 1;
        }
      }
      return n;
    };
    expect(amber(flagstaff)).toBe(0);
    expect(amber(afterDark)).toBeGreaterThan(8);
  });

  it("puts aspen on the flanks, a dirt trail on Elden, and headlamps only at night", () => {
    const base = HORIZON_Y - 1;
    let aspen = 0;
    let dirt = 0;
    for (let y = base - 70; y < base - 8; y += 1) {
      for (let x = humphreys.x - 100; x < agassiz.x + 90; x += 1) {
        const [r, g, b] = at(flagstaff, x, y);
        if (r > 160 && g > 120 && g < 220 && b > 30 && b < 130 && r > b) aspen += 1;
      }
      for (let x = elden.x - 60; x < elden.x + 50; x += 1) {
        const [r, g, b] = at(flagstaff, x, y);
        if (r > 140 && g > 90 && b < 110 && r > b + 30 && g > b) dirt += 1;
      }
    }
    expect(aspen).toBeGreaterThan(20);
    expect(dirt).toBeGreaterThan(12);
    const lamps = (data) => {
      let n = 0;
      for (let y = base - 55; y < base - 28; y += 1) {
        for (let x = elden.x - 20; x < elden.x + 20; x += 1) {
          const [r, g, b] = at(data, x, y);
          if (r > 220 && g > 140 && g < 200 && b < 80) n += 1;
        }
      }
      return n;
    };
    expect(lamps(flagstaff)).toBe(0);
    expect(lamps(paintBackdropPixels(night, "Flagstaff"))).toBeGreaterThan(0);
  });

  it("stays pinned, with no water under the city, and landmarks still do not flip", () => {
    const caps = snowCols(flagstaff);
    expect(Math.abs(caps[0] - humphreys.x)).toBeLessThan(80);
    const water = (r, g, b) => b > r + 25 && b > 90 && g > 70;
    let wet = 0;
    for (let y = 700; y < 1000; y += 1) {
      const [r, g, b] = at(flagstaff, 640, y);
      if (water(r, g, b)) wet += 1;
    }
    expect(wet).toBe(0);
    const wide = paintExtendedBackdropPixels(noon, 30, 10, 240, 320, "Flagstaff");
    const px = (x, y) => {
      const i = (y * wide.width + x) * 4;
      return [wide.data[i], wide.data[i + 1], wide.data[i + 2]];
    };
    // The peaks did not slide when the margin was added. A snow pixel in
    // the picture is the same pixel in the middle of the wide texture.
    const snowY = HORIZON_Y - humphreys.height + 4;
    expect(px(wide.left + humphreys.x, wide.top + snowY)).toEqual(at(flagstaff, humphreys.x, snowY));
    const meadow = (rgb) => {
      const [r, g, b] = rgb;
      return g > r && g > b + 10 && g > 70 && r > 40 && r < 200;
    };
    const pine = (rgb) => {
      const [r, g, b] = rgb;
      return g > r + 8 && g > b && g > 40;
    };
    const band = wide.top + HORIZON_Y - 2;
    let left = 0;
    for (let x = 4; x < wide.left - 4; x += 1) {
      if (meadow(px(x, band)) || pine(px(x, band))) left += 1;
    }
    let right = 0;
    const right0 = wide.left + SCENE_W;
    for (let x = right0 + 4; x < wide.width - 4; x += 1) {
      if (meadow(px(x, band)) || pine(px(x, band))) right += 1;
    }
    expect(left).toBeGreaterThan(150);
    expect(right).toBeGreaterThan(200);
    // The picture's own edge is part of the band. A sky pixel there is
    // the old hard end, inside the phone as well as past it.
    expect(meadow(at(flagstaff, 2, HORIZON_Y - 2)) || pine(at(flagstaff, 2, HORIZON_Y - 2))).toBe(true);
    expect(meadow(at(flagstaff, SCENE_W - 3, HORIZON_Y - 2)) || pine(at(flagstaff, SCENE_W - 3, HORIZON_Y - 2))).toBe(true);
    let marginSnow = 0;
    for (let x = 0; x < wide.left; x += 2) {
      for (let y = wide.top + 120; y < wide.top + HORIZON_Y; y += 3) {
        const [r, g, b] = px(x, y);
        if (r > 250 && g > 250 && b > 250) marginSnow += 1;
      }
    }
    expect(marginSnow).toBe(0);
    expect(themeFor("Flagstaff").extendHorizon.length).toBe(4);
    expect(themeFor("Denver").extendHorizon).toBeUndefined();
    expect(themeFor("Austin").extendHorizon).toBeUndefined();
    for (const quarter of [0, 1, 2, 3]) {
      const props = listProps({
        viewQuarter: quarter,
        buildings: [
          { id: 1, type: "rowhouse", x: 4, y: 4, status: "complete", targetStories: 3, storiesBuilt: 3, variant: 1 },
        ],
        landmarks: [
          { key: "courthouse", x: 6, y: 6 },
          { key: "walkupSkydome", x: 8, y: 8 },
          { key: "heritageSquare", x: 9, y: 7 },
        ],
        parks: [{ name: "Cheesman Park", x: 3, y: 5 }],
        sideQuests: [{ name: "Coors Field", x: 2, y: 2 }],
      });
      expect(props.find((prop) => prop.id.startsWith("b:")).mirror).toBe(quarter % 2 === 1);
      expect(props.filter((prop) => !prop.id.startsWith("b:")).every((prop) => prop.mirror === false)).toBe(true);
    }
  });
});

describe("Flagstaff cabin", () => {
  function house() {
    return listProps({
      buildings: [
        {
          id: 4,
          type: "rowhouse",
          x: 6,
          y: 6,
          status: "complete",
          targetStories: 3,
          storiesBuilt: 3,
          variant: 2,
        },
      ],
      landmarks: [],
      parks: [],
      sideQuests: [],
    })[0];
  }

  it("paints a steep shake roof and a tall narrow ponderosa in the yard", () => {
    const picture = paintPropPixels(house(), noon, "Flagstaff");
    let roof = 0;
    let pine = 0;
    let minX = picture.w;
    let maxX = 0;
    let minY = picture.h;
    let maxY = 0;
    for (let y = 0; y < picture.h; y += 1) {
      for (let x = 0; x < picture.w; x += 1) {
        const i = (y * picture.w + x) * 4;
        if (picture.data[i + 3] === 0) continue;
        const r = picture.data[i];
        const g = picture.data[i + 1];
        const b = picture.data[i + 2];
        if (r > 70 && r < 150 && g > 40 && g < 120 && b < 90 && r > b + 10 && r > g) roof += 1;
        if (g > r + 8 && g > b && g > 60) {
          pine += 1;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    expect(roof).toBeGreaterThan(20);
    expect(pine).toBeGreaterThan(20);
    // Taller than it is wide. A round blob fails this.
    expect(maxY - minY).toBeGreaterThan(maxX - minX);
  });
});
