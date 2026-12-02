// Boston's horizon, painted into the backdrop.
//
// Denver's horizon is a long snowy ridge. Tokyo's is a faded row of
// temples. Flagstaff's is a volcanic pair. This is none of those. Boston
// looks across the Charles at fall trees, a low colonial town, and white
// steeples, with the harbor softening the right-hand edge.
//
// The painter uses picture pixels, not project() and not pen.box(). A lot
// moves when the view turns, and at 90° and 270° an ordinary building
// sprite is mirrored. The river and the steeples must not do either. The
// backdrop is pinned: the same pixels stay behind the city at every
// quarter. Landmarks in the city still go through rotation.js, which never
// mirrors them. This file is not on that path, and drawSkyline does not
// take a view quarter.
//
// The river sits in this picture, above the horizon, on purpose. A blue
// fill under the diamond is the lake that used to tear when the city
// zoomed: the ground moves and a pinned shore does not. The Charles here
// is distant scenery. The city's own prairie stays dry.
//
// Nothing here is a word, a team mark, a race banner, or a gold dome.
// The steeples are plain colonial spires. The lights along the bank are
// gas lamps, and they come on only after dark.

import { rng } from "../pixelPen";

// Day mist is the warm horizon cream. Night mist is the navy. A light mix
// toward that mist is the haze on the brick town. The steeples stay out of
// it. Hazing ivory toward navy is how a spire stops reading as white.
const MIST_DAY = [228, 216, 196];
const MIST_NIGHT = [37, 44, 69];

const BRICK = [154, 80, 77];
const BRICK_DARK = [110, 56, 54];
const IVORY = [232, 224, 204];
const IVORY_SHADE = [196, 186, 164];
const NAVY = [37, 44, 69];
const RIVER = [72, 114, 146];
const RIVER_DARK = [48, 82, 112];
const HARBOR = [156, 172, 180];
const HARBOR_DEEP = [118, 140, 154];
const GRANITE = [176, 172, 164];
const LAMP = [255, 196, 120];
const LAMP_HOT = [255, 220, 170];

// Fall maples. The holes in each crown keep a grove from turning into one
// red blob, and none of these is the pure white a snow test would count.
const MAPLE = [
  [176, 64, 48],
  [196, 112, 48],
  [210, 164, 64],
  [55, 79, 47],
];

// Left to right. oldNorth is the tallest, so a phone still has one spire
// that clears the trees. `half` is the tower width. The spire is narrower.
export const STEEPLE_PLAN = [
  { id: "parkStreet", x: 220, height: 98, half: 6 },
  { id: "oldNorth", x: 470, height: 136, half: 5 },
  { id: "kingsChapel", x: 700, height: 74, half: 7 },
  { id: "arlington", x: 960, height: 112, half: 5 },
];

// Pixels above the horizon base. The band stays in the sky picture. The
// ground painter covers everything from the horizon down, so this water
// cannot become a lake under the lots.
export const RIVER_BAND = { top: 42, bottom: 26 };

// Gas lamps along the near bank. Scenery, not windows you can tap. They
// stay off during the day so noon does not glow.
export const LAMP_XS = [140, 300, 420, 560, 680, 820, 940, 1080, 1180];

function haze(pigment, light, amount) {
  const night = Math.min(1, Math.max(light.stars || 0, (light.windowLight || 0) * 0.4));
  const mist = MIST_DAY.map((v, i) => Math.round(v + (MIST_NIGHT[i] - v) * night));
  return pigment.map((v, i) => Math.round(v + (mist[i] - v) * amount));
}

function paintMaple(pen, cx, cy, r) {
  const rand = rng(cx * 13 + cy);
  for (let dy = -r; dy <= r; dy += 1) {
    for (let dx = -r; dx <= r; dx += 1) {
      if (dx * dx + dy * dy > r * r) continue;
      if ((dx + dy + r) % 3 === 0) continue;
      const leaf = MAPLE[Math.abs(dx * 2 + dy + Math.floor(rand() * 2)) % MAPLE.length];
      pen.put(cx + dx, cy + dy, leaf);
    }
  }
  const trunk = [90, 58, 40];
  for (let i = 0; i < Math.max(3, Math.round(r * 0.7)); i += 1) pen.put(cx, cy + i, trunk);
}

function paintFarBank(pen, base) {
  for (let x = 30; x < 1100; x += 36) {
    paintMaple(pen, x, base - RIVER_BAND.top - 6, 5);
  }
}

function paintSteeple(pen, steeple, base, light) {
  const foot = base;
  const tip = foot - steeple.height;
  const skirt = steeple.half + 16;
  for (let y = foot - 22; y <= foot; y += 1) {
    for (let dx = -skirt; dx <= skirt; dx += 1) {
      if ((dx + y) % 5 === 0) continue;
      const brick = (dx + y) % 2 === 0 ? BRICK : BRICK_DARK;
      pen.put(steeple.x + dx, y, haze(brick, light, 0.12));
    }
  }
  const towerTop = tip + 24;
  for (let y = towerTop; y < foot - 16; y += 1) {
    for (let dx = -steeple.half; dx <= steeple.half; dx += 1) {
      const edge = Math.abs(dx) >= steeple.half - 1;
      pen.put(steeple.x + dx, y, edge ? IVORY_SHADE : IVORY);
    }
  }
  // Two dark openings in the belfry. They are holes in the tower, not
  // letters, and they are not the pair of lanterns on the close landmark.
  const belfry = towerTop + 10;
  pen.put(steeple.x - 2, belfry, NAVY);
  pen.put(steeple.x - 2, belfry + 1, NAVY);
  pen.put(steeple.x + 2, belfry, NAVY);
  pen.put(steeple.x + 2, belfry + 1, NAVY);
  for (let i = 0; i < 24; i += 1) {
    const w = Math.max(0, steeple.half - Math.floor((i * (steeple.half + 1)) / 24));
    for (let dx = -w; dx <= w; dx += 1) pen.put(steeple.x + dx, towerTop - i, dx > 0 ? IVORY_SHADE : IVORY);
  }
}

function paintRiver(pen, base) {
  const y0 = base - RIVER_BAND.top;
  const y1 = base - RIVER_BAND.bottom;
  for (let y = y0; y <= y1; y += 1) {
    for (let x = 40; x < 1120; x += 1) {
      const wave = (x + y * 3) % 9 === 0;
      if ((x + y) % 11 === 0) continue;
      pen.put(x, y, wave ? RIVER_DARK : RIVER);
    }
  }
  // A low granite bridge, two piers and a deck. No name on it.
  const deck = y1 - 2;
  for (let x = 540; x < 700; x += 1) {
    pen.put(x, deck, GRANITE);
    pen.put(x, deck + 1, [140, 136, 128]);
  }
  for (let i = 0; i < 8; i += 1) {
    pen.put(568, deck + i, GRANITE);
    pen.put(660, deck + i, GRANITE);
  }
}

function paintNearTrees(pen, base) {
  for (let x = 16; x < 1264; x += 20) {
    if (x > 1080) continue;
    const tall = x % 40 < 20;
    paintMaple(pen, x, base - (tall ? 4 : 10), tall ? 9 : 6);
  }
}

// The harbor is a soft edge, not a second river under the city. It sits
// on the right, low, and the pixels thin out so it fades into the bank
// instead of ending in a hard rectangle.
function paintHarbor(pen, base) {
  for (let y = base - 16; y <= base; y += 1) {
    const reach = 980 + (base - y) * 8;
    for (let x = reach; x < 1270; x += 1) {
      if ((x + y) % 3 === 0) continue;
      const deep = y > base - 6;
      pen.put(x, y, deep ? HARBOR_DEEP : HARBOR);
    }
  }
}

function paintLamps(pen, base, light) {
  const night = Math.min(1, Math.max(light.stars || 0, light.windowLight || 0));
  if (night < 0.45) return;
  for (const x of LAMP_XS) {
    const y = base - 8;
    pen.put(x, y, NAVY);
    pen.put(x, y - 1, NAVY);
    pen.put(x, y - 2, NAVY);
    pen.put(x, y - 4, LAMP);
    pen.put(x - 1, y - 4, LAMP_HOT);
    pen.put(x + 1, y - 4, LAMP);
    pen.put(x, y - 5, LAMP_HOT);
  }
}

export function drawSkyline(pen, horizonY, light) {
  const base = horizonY - 1;
  paintFarBank(pen, base);
  for (const steeple of STEEPLE_PLAN) paintSteeple(pen, steeple, base, light);
  paintRiver(pen, base);
  paintNearTrees(pen, base);
  paintHarbor(pen, base);
  paintLamps(pen, base, light);
}
