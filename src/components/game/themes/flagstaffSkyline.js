// Flagstaff's horizon, painted into the backdrop.
//
// Denver's horizon is a long blue-gray ridge with snow on every peak.
// This is not that ridge. Flagstaff looks north at a tight volcanic pair,
// Humphreys and Agassiz, with small snowcaps, and at Mount Elden off to
// the side as a lower forested shoulder. The shared seven-peak painter
// cannot make that shape, which is why this file exists.
//
// The painter uses picture pixels, not project() and not pen.box(). A lot
// moves when the view turns, and at 90° and 270° an ordinary building
// sprite is mirrored. The peaks must not do either. The backdrop is pinned:
// the same pixels stay behind the city at every quarter. Landmarks in the
// city still go through rotation.js, which never mirrors them. This file
// is not on that path.
//
// Nothing here is a word, a team mark, a Route 66 shield, or a race logo.
// The lookout on Elden is a tiny cabin on posts. The lights along the base
// are amber dots, and only after dark.

import { mul, rng } from "../pixelPen";

// Day mist is the theme's deep horizon blue. Night mist is the dark-sky
// navy. A light mix toward that mist is the haze. Too much of it, and the
// rust turns gray and the peaks start to look like Denver's range.
const MIST_DAY = [42, 58, 82];
const MIST_NIGHT = [12, 20, 34];

const VOLCANIC = [132, 64, 46];
const VOLCANIC_LIT = [176, 92, 58];
const BASALT = [58, 52, 48];
const PINE = [30, 61, 40];
const PINE_LIT = [78, 148, 86];
const TRUNK = [90, 58, 32];
const WOOD = [150, 108, 64];
const ROOF = [92, 52, 36];
const NEON = [244, 160, 48];
const NEON_HOT = [255, 196, 90];

// The skyline, left to right. Humphreys is the high summit. Agassiz sits
// against it, a little lower, so the two read as one volcano with a high
// saddle. Elden is farther east, shorter, and forested. `snow` is how many
// pixels of the summit stay white. Elden has none.
export const PEAK_PLAN = [
  { id: "humphreys", x: 520, baseHalf: 132, height: 154, snow: 20 },
  { id: "agassiz", x: 608, baseHalf: 112, height: 136, snow: 14 },
  { id: "elden", x: 940, baseHalf: 168, height: 74, snow: 0, forest: true, lookout: true },
];

// Amber dots along the town, under the peaks. They are scenery, not windows
// you can tap. They stay off during the day so noon does not glow.
const TOWN_LIGHTS = [180, 260, 340, 430, 510, 640, 760, 860, 1020, 1120, 1200];

function haze(pigment, light, horizonY, y, amount) {
  const night = Math.min(1, Math.max(light.stars || 0, (light.windowLight || 0) * 0.4));
  const mist = MIST_DAY.map((v, i) => Math.round(v + (MIST_NIGHT[i] - v) * night));
  const up = Math.max(0, Math.min(1, (horizonY - y) / 180));
  const fog = Math.min(0.22, amount + up * 0.06);
  const faded = pigment.map((v, i) => Math.round(v + (mist[i] - v) * fog));
  const tint = (light.mountain || [1, 1, 1]).map((v) => 0.9 + 0.1 * v);
  return mul(faded, tint);
}

// A stratovolcano profile: narrow at the top, wide at the base, with the
// width growing slower than a straight triangle so the saddle between the
// two high peaks stays high. Snow is left unhazed. Hazing white toward
// navy is how a snowcap stops being snow.
function paintPeak(pen, peak, base, light, horizonY) {
  const peakY = base - peak.height;
  for (let y = peakY; y < base; y += 1) {
    const t = (y - peakY) / peak.height;
    const span = Math.max(1, Math.round(peak.baseHalf * Math.pow(t, 0.72)));
    for (let dx = -span; dx <= span; dx += 1) {
      const lit = dx < span * 0.2;
      const shade = dx > span * 0.45;
      if (peak.snow && y < peakY + peak.snow) {
        pen.put(peak.x + dx, y, shade ? [252, 252, 255] : [255, 255, 255]);
        continue;
      }
      let pigment;
      if (peak.forest) {
        const rock = (dx + y) % 6 === 0;
        pigment = rock ? BASALT : lit ? PINE_LIT : PINE;
      } else {
        pigment = shade ? BASALT : lit ? VOLCANIC_LIT : VOLCANIC;
      }
      pen.put(peak.x + dx, y, haze(pigment, light, horizonY, y, 0.08));
    }
  }
}

// A cabin on posts. It has to stay a few pixels wide or it disappears at
// phone size, and it has to stay darker than the snowcaps so Elden does
// not grow a third white summit.
function paintLookout(pen, x, peakY, light, horizonY) {
  for (let i = 0; i < 9; i += 1) {
    const c = haze(WOOD, light, horizonY, peakY - i, 0.04);
    pen.put(x - 2, peakY - i, c);
    pen.put(x + 2, peakY - i, c);
  }
  for (let dx = -5; dx <= 5; dx += 1) {
    pen.put(x + dx, peakY - 9, haze(WOOD, light, horizonY, peakY - 9, 0.04));
    pen.put(x + dx, peakY - 10, haze(WOOD, light, horizonY, peakY - 10, 0.04));
    pen.put(x + dx, peakY - 11, haze(ROOF, light, horizonY, peakY - 11, 0.04));
  }
  pen.put(x, peakY - 13, haze(ROOF, light, horizonY, peakY - 13, 0.04));
}

// Ponderosa pines keep their green up high and the trunk bare below. A
// bush that starts at the ground reads as a different tree. The row is
// dense on purpose: it is the forest at the foot of the peaks, not one
// specimen in a yard. The yard version is on the cabin in the city.
function paintPonderosaBand(pen, base, light, horizonY) {
  for (let x = 16; x < 1264; x += 8) {
    const trunkH = 7 + (x % 5);
    const crown = 14 + ((x * 3) % 12);
    for (let i = 0; i < trunkH; i += 1) {
      pen.put(x, base - i, haze(TRUNK, light, horizonY, base - i, 0.05));
    }
    const top = base - trunkH;
    for (let dy = 0; dy < crown; dy += 1) {
      const w = Math.max(0, Math.round((crown - dy) * 0.38));
      for (let dx = -w; dx <= w; dx += 1) {
        const pigment = dx < 0 ? PINE_LIT : PINE;
        pen.put(x + dx, top - dy, haze(pigment, light, horizonY, top - dy, 0.05));
      }
    }
  }
}

// A soft diagonal of slightly lighter navy, then a handful of stars on
// top of it. The shared sky painter only adds stars once the clock says
// they are out. Flagstaff's sky is dark enough in the daytime that a
// faint band should still be there at noon. Bright stars stay off pure
// white so they are not counted as snow.
function paintMilkyWay(pen, light, horizonY) {
  const night = Math.min(1, Math.max(light.stars || 0, (light.windowLight || 0) * 0.6));
  const boost = 14 + Math.round(night * 30);
  for (let i = 0; i < 1600; i += 1) {
    if ((i + Math.floor(i / 180)) % 4 !== 0) continue;
    const x = 60 + ((i * 41) % 1160);
    const y = 16 + (i % 7) + Math.floor((i % 180) / 3);
    if (y > horizonY * 0.48) continue;
    pen.put(x, y, [0x14 + boost, 0x22 + Math.round(boost * 0.55), 0x40 + boost]);
  }
  const rand = rng(19);
  const n = 52 + Math.round(night * 36);
  for (let i = 0; i < n; i += 1) {
    const x = Math.floor(rand() * 1280);
    const y = Math.floor(rand() * horizonY * 0.5);
    const bright = rand() > 0.62;
    const c = bright
      ? [255, 252, 236]
      : [170 + Math.round(night * 50), 176 + Math.round(night * 40), 200];
    pen.put(x, y, c);
  }
}

function paintTownLights(pen, base, light) {
  const night = Math.min(1, Math.max(light.stars || 0, light.windowLight || 0));
  if (night < 0.45) return;
  for (const x of TOWN_LIGHTS) {
    const y = base - 16 - (x % 6);
    pen.put(x, y, NEON);
    pen.put(x + 1, y, NEON_HOT);
    pen.put(x, y + 1, NEON);
  }
}

export function drawSkyline(pen, horizonY, light) {
  const base = horizonY - 1;
  paintMilkyWay(pen, light, horizonY);
  // Elden first, then the high pair, so the cluster sits in front of the
  // shoulder where they would overlap. The trees come last and cover the
  // feet of every slope. The lookout is painted after the trees so the
  // canopy cannot eat the cabin.
  const elden = PEAK_PLAN.find((peak) => peak.id === "elden");
  const highs = PEAK_PLAN.filter((peak) => peak.id !== "elden");
  paintPeak(pen, elden, base, light, horizonY);
  for (const peak of highs) paintPeak(pen, peak, base, light, horizonY);
  paintPonderosaBand(pen, base, light, horizonY);
  if (elden.lookout) paintLookout(pen, elden.x, base - elden.height, light, horizonY);
  paintTownLights(pen, base, light);
}
