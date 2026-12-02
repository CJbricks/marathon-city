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
//
// The picture is 1280 wide. A short wide window is wider than the scaled
// picture, and the extra columns used to repeat whichever pixel was on
// the edge. The pines and the meadow stopped inside the picture, so the
// sides of the viewport were bare sky over prairie. Humphreys, Agassiz,
// and Elden stay on their columns. The pine row and the meadow keep the
// same spacing and continue past both edges. drawSkyline and extendHorizon
// do not take a view quarter. Turning the city leaves the peaks where
// they were.

import { HORIZON_Y } from "../sceneLayout";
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

// The picture width. The pine rhythm and the town lights are measured in
// scene pixels, so a column past this edge is the next step of the same
// row rather than a new drawing.
const PICTURE_W = 1280;

// Same three stops as the theme sky. The margin used to copy one edge
// pixel, and once a pine sat on that edge the copy became a flat green
// bar between the trees. These stops refill that bar with the sky the
// picture already uses, dither and all, before the trees are painted.
const SKY_DAY = [
  [0x1a, 0x2c, 0x4a],
  [0x24, 0x36, 0x56],
  [0x2a, 0x3a, 0x52],
];
const SKY_NIGHT = [
  [0x0c, 0x14, 0x22],
  [0x12, 0x1a, 0x2e],
  [0x1a, 0x24, 0x36],
];

function mod(n, m) {
  return ((n % m) + m) % m;
}

function skyStops(light) {
  const t = Math.min(1, Math.max(light.stars || 0, (light.windowLight || 0) * 0.45));
  return SKY_DAY.map((stop, band) => stop.map((v, i) => Math.round(v + (SKY_NIGHT[band][i] - v) * t)));
}

function skyPixel(stops, pictureY, sceneX) {
  const t = Math.min(1, pictureY / Math.max(1, HORIZON_Y));
  const [top, mid, horizon] = stops;
  const c =
    t < 0.5
      ? top.map((v, i) => Math.round(v + (mid[i] - v) * (t * 2)))
      : mid.map((v, i) => Math.round(v + (horizon[i] - v) * ((t - 0.5) * 2)));
  const dither = pictureY % 4 === 3 && mod(sceneX + pictureY, 2) === 0;
  return dither ? c.map((v) => Math.min(255, v + 8)) : c;
}

// Side columns only. The 1280 block already has its sky, and refilling it
// would erase a star. band is how many rows above the horizon the trees
// can reach. Above that, the edge pixel is sky, and copying it is fine.
function prefillMarginSky(pen, horizonY, light, originX, band) {
  const pictureLeft = -originX;
  const pictureRight = pictureLeft + PICTURE_W;
  if (pictureLeft === 0 && pen.width === PICTURE_W) return;
  const stops = skyStops(light);
  const top = horizonY - HORIZON_Y;
  const y0 = Math.max(0, horizonY - band);
  const y1 = Math.min(pen.height - 1, horizonY);
  for (let y = y0; y <= y1; y += 1) {
    const pictureY = y - top;
    for (let x = 0; x < pen.width; x += 1) {
      if (x >= pictureLeft && x < pictureRight) continue;
      pen.put(x, y, skyPixel(stops, pictureY, originX + x));
    }
  }
}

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
        // Picture row, not the pen row. A tall backdrop shifts pen y, and
        // using that shifted the speckles on Elden so the wide window no
        // longer matched the picture.
        const pictureY = y - (horizonY - HORIZON_Y);
        const rock = (dx + pictureY) % 6 === 0;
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

// First tree of the original band, and the step between trunks. The row
// used to stop at x = 1266, which is a hard end even before the side
// columns. Continuing the same step in both directions keeps tree 14
// where it was and puts the next trunk on either side of the picture.
export const PINE_START = 14;
export const PINE_STEP = 11;

function paintPonderosaBand(pen, base, light, horizonY, originX) {
  const scene0 = originX;
  const scene1 = originX + pen.width;
  let scene = PINE_START + Math.floor((scene0 - PINE_START - 8) / PINE_STEP) * PINE_STEP;
  for (; scene < scene1 + 8; scene += PINE_STEP) {
    const tall = mod(scene, 22) < 11;
    paintPine(pen, scene - originX, base, light, horizonY, tall);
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

function paintFoothills(pen, base, originX) {
  // The meadow is the ground band under the trees. The same modulo, on
  // scene x, so a tuft on the left edge of the picture is the neighbor of
  // the tuft just outside it. The cinder stays on the high pair only.
  const scene0 = originX;
  const scene1 = originX + pen.width;
  for (let scene = scene0; scene < scene1; scene += 1) {
    const x = scene - originX;
    const h = 3 + mod(scene, 4);
    for (let i = 0; i < h; i += 1) {
      if (mod(scene + i * 3, 6) === 0) continue;
      pen.put(x, base - i, mod(scene, 5) === 0 ? MEADOW_LIT : MEADOW);
    }
  }
  for (const peak of PEAK_PLAN) {
    if (peak.forest) continue;
    const cx = peak.x - originX;
    for (let dx = -36; dx <= 36; dx += 1) {
      const y = base - 6 - (Math.abs(dx) % 4);
      pen.put(cx + dx, y, Math.abs(dx) % 3 === 0 ? CINDER : CINDER_DARK);
      pen.put(cx + dx, y - 1, CINDER_DARK);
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

function paintAspenGroves(pen, base, originX) {
  const humphreys = PEAK_PLAN.find((peak) => peak.id === "humphreys");
  const agassiz = PEAK_PLAN.find((peak) => peak.id === "agassiz");
  const elden = PEAK_PLAN.find((peak) => peak.id === "elden");
  paintAspen(pen, humphreys.x - 78 - originX, base - 46, 8);
  paintAspen(pen, agassiz.x + 62 - originX, base - 40, 7);
  paintAspen(pen, elden.x - 62 - originX, base - 36, 6);
}

// Elden Lookout is a dirt path of switchbacks, not a road and not a mark.
// Two pixels wide is as much as the shoulder can hold before the trail
// becomes a stripe.
const DIRT = [168, 124, 78];
const DIRT_DARK = [112, 78, 48];

function paintEldenTrail(pen, base, originX) {
  const elden = PEAK_PLAN.find((peak) => peak.id === "elden");
  const peakY = base - elden.height;
  const x = elden.x - originX;
  const legs = [
    [x - 46, base - 8, x + 30, base - 24],
    [x + 30, base - 24, x - 22, base - 40],
    [x - 22, base - 40, x + 14, base - 56],
    [x + 14, base - 56, x, peakY + 4],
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
function paintRunners(pen, base, light, originX) {
  const night = Math.min(1, Math.max(light.stars || 0, light.windowLight || 0));
  if (night < 0.45) return;
  const elden = PEAK_PLAN.find((peak) => peak.id === "elden");
  const x = elden.x - originX;
  const spots = [
    [x - 8, base - 18],
    [x + 6, base - 34],
    [x - 2, base - 50],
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
function paintMilkyWay(pen, light, horizonY, originX) {
  const night = Math.min(1, Math.max(light.stars || 0, (light.windowLight || 0) * 0.6));
  const boost = 14 + Math.round(night * 30);
  // horizonY on the wide backdrop is the picture's horizon plus the extra
  // sky rows. The band is measured on the picture, or a tall phone would
  // slide the stars up into that extra sky.
  const top = horizonY - HORIZON_Y;
  for (let i = 0; i < 1600; i += 1) {
    if ((i + Math.floor(i / 180)) % 4 !== 0) continue;
    const x = 60 + ((i * 41) % 1160);
    const y = 16 + (i % 7) + Math.floor((i % 180) / 3);
    if (y > HORIZON_Y * 0.48) continue;
    pen.put(x - originX, top + y, [0x14 + boost, 0x22 + Math.round(boost * 0.55), 0x40 + boost]);
  }
  const rand = rng(19);
  const n = 52 + Math.round(night * 36);
  for (let i = 0; i < n; i += 1) {
    let x = Math.floor(rand() * PICTURE_W);
    const y = Math.floor(rand() * HORIZON_Y * 0.5);
    // A star on the edge column is copied across the whole margin and
    // becomes a bright streak. One pixel in keeps that column sky.
    if (x === 0) x = 1;
    if (x === PICTURE_W - 1) x = PICTURE_W - 2;
    const bright = rand() > 0.62;
    const c = bright
      ? [255, 252, 236]
      : [170 + Math.round(night * 50), 176 + Math.round(night * 40), 200];
    pen.put(x - originX, top + y, c);
  }
}

function paintOneLight(pen, scene, base, originX) {
  const x = scene - originX;
  const y = base - 16 - mod(scene, 6);
  pen.put(x, y, NEON);
  pen.put(x + 1, y, NEON_HOT);
  pen.put(x, y + 1, NEON);
}

function paintTownLights(pen, base, light, originX) {
  const night = Math.min(1, Math.max(light.stars || 0, light.windowLight || 0));
  if (night < 0.45) return;
  for (const scene of TOWN_LIGHTS) paintOneLight(pen, scene, base, originX);
  // The listed dots stay put. The same 90px step continues past both
  // ends so the row does not stop at the picture. Dots inside the
  // original run are skipped, or a second lamp would land on the town.
  const scene0 = originX;
  const scene1 = originX + pen.width;
  const step = 90;
  const first = TOWN_LIGHTS[0];
  const last = TOWN_LIGHTS[TOWN_LIGHTS.length - 1];
  for (let scene = first - step; scene > scene0 - 4; scene -= step) {
    if (scene > 40 && scene < last) continue;
    paintOneLight(pen, scene, base, originX);
  }
  for (let scene = last + step; scene < scene1 + 4; scene += step) {
    if (scene > first && scene < 1240) continue;
    paintOneLight(pen, scene, base, originX);
  }
}

// originX is the scene x at pen x = 0. The picture passes 0. The wide
// backdrop passes a negative origin so the columns past the picture
// continue the same pines and the same meadow. The peaks are not tiled.
function paintHorizon(pen, horizonY, light, originX) {
  const base = horizonY - 1;
  // Taller than a ponderosa, so a crown that crosses into the margin is
  // painted on sky and not on a copied pine pixel.
  prefillMarginSky(pen, horizonY, light, originX, 56);
  paintMilkyWay(pen, light, horizonY, originX);
  // Elden first, then the high pair, so the cluster sits in front of the
  // shoulder where they would overlap. The trees come last and cover the
  // feet of every slope. The lookout is painted after the trees so the
  // canopy cannot eat the cabin.
  const elden = PEAK_PLAN.find((peak) => peak.id === "elden");
  const highs = PEAK_PLAN.filter((peak) => peak.id !== "elden");
  const place = (peak) => ({ ...peak, x: peak.x - originX });
  paintPeak(pen, place(elden), base, light, horizonY);
  for (const peak of highs) paintPeak(pen, place(peak), base, light, horizonY);
  paintAspenGroves(pen, base, originX);
  paintFoothills(pen, base, originX);
  paintPonderosaBand(pen, base, light, horizonY, originX);
  paintEldenTrail(pen, base, originX);
  if (elden.lookout) paintLookout(pen, elden.x - originX, base - elden.height, light, horizonY);
  paintRunners(pen, base, light, originX);
  paintTownLights(pen, base, light, originX);
}

export function drawSkyline(pen, horizonY, light) {
  paintHorizon(pen, horizonY, light, 0);
}

export function extendHorizon(pen, horizonY, light, originX) {
  paintHorizon(pen, horizonY, light, originX);
}
