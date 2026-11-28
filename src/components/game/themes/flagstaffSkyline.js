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
// are amber dots, and only after dark. The dirt switchbacks, the aspen
// patches, the meadow, and the cinder skirt are the country a long trail
// crosses north of town: Elden's lookout path, aspen on the dry hills,
// the open grass at Buffalo Park, and volcanic cinders at the foot of the
// peaks. They are not a photograph, and they are not a bib or a banner.
// A few runners show up only at night, as dark specks with a headlamp.

import { mul, rng } from "../pixelPen";

// Day mist is the theme's deep horizon blue. Night mist is the dark-sky
// navy. A light mix toward that mist is the haze. Too much of it, and the
// charcoal lifts toward blue and the peaks start to look like Denver's range.
const MIST_DAY = [42, 58, 82];
const MIST_NIGHT = [12, 20, 34];

// The high peaks are basalt, not the red sandstone of the town. The shade
// leans purple-gray so a slope still has a face. Snow stays white and is
// not run through this haze.
const ROCK = [58, 54, 52];
const ROCK_LIT = [84, 80, 82];
const ROCK_SHADE = [46, 40, 58];
const PINE = [30, 61, 40];
const PINE_BODY = [47, 106, 64];
const PINE_LIT = [110, 176, 98];
const TRUNK = [138, 69, 40];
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
        pigment = rock ? ROCK : lit ? PINE_LIT : PINE;
      } else {
        pigment = shade ? ROCK_SHADE : lit ? ROCK_LIT : ROCK;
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

// One distant ponderosa. Same idea as the yard tree: a bare reddish trunk
// and stacked branch layers, narrow enough that a row of them stays a
// forest of pines instead of one brown hedge. The highlight is not hazed
// as hard as the rock. Hazing the needles toward the sky washed the green
// out, and the trunk was all that was left.
function paintPine(pen, x, base, light, horizonY, tall) {
  const trunkH = tall ? 12 : 8;
  for (let i = 0; i < trunkH; i += 1) {
    pen.put(x, base - i, haze(TRUNK, light, horizonY, base - i, 0.04));
  }
  const tiers = tall ? 4 : 3;
  let top = base - trunkH + 2;
  for (let tier = 0; tier < tiers; tier += 1) {
    const w = Math.max(1, (tall ? 5 : 4) - tier);
    const rows = tall ? 5 : 4;
    for (let dy = 0; dy < rows; dy += 1) {
      const span = Math.max(0, w - Math.floor((dy * w) / rows));
      for (let dx = -span; dx <= span; dx += 1) {
        const pigment = dx === span ? PINE_LIT : dx < 0 ? PINE : PINE_BODY;
        pen.put(x + dx, top - dy, haze(pigment, light, horizonY, top - dy, 0.03));
      }
    }
    top -= rows - 1;
  }
}

function paintPonderosaBand(pen, base, light, horizonY) {
  for (let x = 14; x < 1266; x += 11) {
    paintPine(pen, x, base, light, horizonY, x % 22 < 11);
  }
}

// Buffalo Park is an open meadow in front of the peaks, and the ground
// under the high pair is cinder: red-black, not the sandstone of the
// buildings and not the charcoal of the summits. Both sit in the backdrop,
// above the horizon, so the city's own prairie is still the dust below.
const MEADOW = [106, 148, 62];
const MEADOW_LIT = [156, 184, 78];
const CINDER = [92, 36, 32];
const CINDER_DARK = [36, 24, 26];

function paintFoothills(pen, base) {
  for (let x = 12; x < 1268; x += 1) {
    const h = 3 + (x % 4);
    for (let i = 0; i < h; i += 1) {
      if ((x + i * 3) % 6 === 0) continue;
      pen.put(x, base - i, x % 5 === 0 ? MEADOW_LIT : MEADOW);
    }
  }
  for (const peak of PEAK_PLAN) {
    if (peak.forest) continue;
    for (let dx = -36; dx <= 36; dx += 1) {
      const y = base - 6 - (Math.abs(dx) % 4);
      pen.put(peak.x + dx, y, Math.abs(dx) % 3 === 0 ? CINDER : CINDER_DARK);
      pen.put(peak.x + dx, y - 1, CINDER_DARK);
    }
  }
}

// Small groves on the lower flanks. Gold, with holes, so a grove is not a
// second snowcap and not a solid blob. They stay off the summits.
const ASPEN = [
  [212, 176, 64],
  [232, 204, 96],
  [168, 132, 48],
];

function paintAspen(pen, cx, cy, r) {
  for (let dy = -r; dy <= r; dy += 1) {
    for (let dx = -r; dx <= r; dx += 1) {
      if (dx * dx + dy * dy > r * r) continue;
      if ((dx + dy + r) % 3 === 0) continue;
      pen.put(cx + dx, cy + dy, ASPEN[Math.abs(dx * 2 + dy) % ASPEN.length]);
    }
  }
}

function paintAspenGroves(pen, base) {
  const humphreys = PEAK_PLAN.find((peak) => peak.id === "humphreys");
  const agassiz = PEAK_PLAN.find((peak) => peak.id === "agassiz");
  const elden = PEAK_PLAN.find((peak) => peak.id === "elden");
  paintAspen(pen, humphreys.x - 78, base - 46, 8);
  paintAspen(pen, agassiz.x + 62, base - 40, 7);
  paintAspen(pen, elden.x - 62, base - 36, 6);
}

// Elden Lookout is a dirt path of switchbacks, not a road and not a mark.
// Two pixels wide is as much as the shoulder can hold before the trail
// becomes a stripe.
const DIRT = [168, 124, 78];
const DIRT_DARK = [112, 78, 48];

function paintEldenTrail(pen, base) {
  const elden = PEAK_PLAN.find((peak) => peak.id === "elden");
  const peakY = base - elden.height;
  const legs = [
    [elden.x - 46, base - 8, elden.x + 30, base - 24],
    [elden.x + 30, base - 24, elden.x - 22, base - 40],
    [elden.x - 22, base - 40, elden.x + 14, base - 56],
    [elden.x + 14, base - 56, elden.x, peakY + 4],
  ];
  for (const [x0, y0, x1, y1] of legs) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const x = Math.round(x0 + (x1 - x0) * t);
      const y = Math.round(y0 + (y1 - y0) * t);
      pen.put(x, y, DIRT);
      pen.put(x, y + 1, DIRT_DARK);
    }
  }
}

// Three specks on that path after dark. A body is two dark pixels. The
// lamp is one amber pixel above them. No number, no vest, no word.
function paintRunners(pen, base, light) {
  const night = Math.min(1, Math.max(light.stars || 0, light.windowLight || 0));
  if (night < 0.45) return;
  const elden = PEAK_PLAN.find((peak) => peak.id === "elden");
  const spots = [
    [elden.x - 8, base - 18],
    [elden.x + 6, base - 34],
    [elden.x - 2, base - 50],
  ];
  const body = [22, 16, 18];
  for (const [x, y] of spots) {
    pen.put(x, y, body);
    pen.put(x, y - 1, body);
    pen.put(x, y - 3, NEON);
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
  paintAspenGroves(pen, base);
  paintFoothills(pen, base);
  paintPonderosaBand(pen, base, light, horizonY);
  paintEldenTrail(pen, base);
  if (elden.lookout) paintLookout(pen, elden.x, base - elden.height, light, horizonY);
  paintRunners(pen, base, light);
  paintTownLights(pen, base, light);
}
