// Boston's horizon, painted into the backdrop.
//
// Denver's horizon is a long snowy ridge. Tokyo's is a faded row of
// temples. Flagstaff's is a volcanic pair. This is none of those. Boston
// looks across the Charles at a low brick shore, fall trees, and colonial
// church steeples.
//
// The painter uses picture pixels, not project() and not pen.box(). A lot
// moves when the view turns, and at 90° and 270° an ordinary building
// sprite is mirrored. The river and the steeples must not do either.
// drawSkyline and extendHorizon do not take a view quarter. Turning the
// city leaves the shore where it was.
//
// The picture is 1280 wide. A wide window is wider than that. The extra
// columns used to repeat one edge pixel, so the river stopped. The shore
// is one 640px tile, repeated. The ripple's period divides 640, and the
// negative side uses a positive modulo, so the water does not change
// shade where a tile starts. A formula based on 9 and 11 did not divide
// the tile, and the seam showed up as a darker block.
//
// The steeples are churches on that shore: a brick tower, a belfry, then
// a short spire. They are not even white needles standing in the water.
// The trees are canopies, not one-pixel dots.
//
// The river is the far-ground strip, the first rows under the horizon.
// It used to sit higher, a blue band with sky and then the dark green
// far ground still showing under the steeples. That read as a stripe
// floating above the bank. The feet now stand on the row above the
// water, and the prairie painter leaves those rows alone (keepFar),
// or it would paint the green back on top of the Charles. The mid and
// near ground under the river stay dry.
//
// The clouds are cumulus: a flat cool belly, a body, and lobes with an
// ivory cap on the top-left.
// A single ellipse was a flat oval. Four shapes take turns so they are
// not copies. At night every tone is pulled toward navy, or the clouds
// would hide the stars. Nothing here is a word, a team mark, a race
// banner, or a gold dome. The lamps come on only at night.

import { rng } from "../pixelPen";
import { HORIZON_Y } from "../sceneLayout";

const BRICK = [154, 80, 77];
const BRICK_DARK = [110, 56, 54];
const IVORY = [232, 224, 204];
const IVORY_SHADE = [196, 186, 164];
const NAVY = [37, 44, 69];
const RIVER = [78, 122, 152];
const RIVER_DARK = [62, 104, 136];
const RIVER_LIT = [102, 146, 174];
const WINE = [101, 38, 49];
const ORANGE = [201, 120, 48];
const GOLD = [230, 196, 92];
const TRUNK = [92, 58, 36];
const ROOF = [92, 48, 44];
const LAMP = [255, 196, 120];
const LAMP_HOT = [255, 220, 170];
// Mud in the gaps between the blocks. Sky showing on the row above the
// water looked like the shore was floating. Brick and trunks paint over
// this, so the line only shows where the bank is open.
const BANK = [92, 64, 48];

const LEAVES = [WINE, BRICK, ORANGE, GOLD, BRICK_DARK];

// One repeat of the shore. 1280 is two tiles. The ripple period below
// divides this, which is what keeps the water continuous at the join.
export const HORIZON_TILE = 640;
const RIPPLE = 16;

// How far the church feet sit above the ground line. Zero puts the feet
// on the last sky row, which is the row above the river. A lift of 58
// held the steeples up in the sky. The water then floated under them,
// and the dark green far ground still showed at the bank.
export const SHORE_LIFT = 0;

// The Charles, in rows down from the horizon. This is the far-ground
// strip the prairie used to paint dark green. boston.js sets farUntil
// to the same number and keepFar, so the two cannot drift apart and
// leave a green line under the water or a gap above it.
export const RIVER_DEPTH = 20;

export function riverRows(horizonY) {
  return { top: horizonY, bottom: horizonY + RIVER_DEPTH - 1 };
}

// Gas lamps sit just above the tree crowns, along the bank. They used to
// be 8px above the lifted feet. With the feet on the water, that buried
// the lamps in the fall crowns, and the amber disappeared into the leaves.
// 40px clears the tallest canopy and stays under the spires.
export const LAMP_ABOVE_BASE = 40;

// Irregular x, and heights that are not the same. oldNorth is the tall
// one, and it is still a church, not a monument. A second copy of each
// sits one tile over.
export const TILE_STEEPLES = [
  { id: "oldNorth", x: 70, height: 88, half: 11 },
  { id: "parkStreet", x: 280, height: 64, half: 9 },
  { id: "kingsChapel", x: 560, height: 48, half: 8 },
];

// Low brick blocks the steeples stand on. Varied widths, not a wall.
const TILE_BLOCKS = [
  { x: 28, w: 54, h: 16 },
  { x: 86, w: 40, h: 22 },
  { x: 168, w: 70, h: 14 },
  { x: 250, w: 36, h: 18 },
  { x: 308, w: 48, h: 20 },
  { x: 390, w: 62, h: 15 },
  { x: 470, w: 34, h: 19 },
  { x: 512, w: 58, h: 24 },
  { x: 590, w: 40, h: 13 },
];

// Clusters, not a dotted line. Each one stays inside the tile so the
// repeat does not slice a canopy in half.
const TILE_GROVES = [
  { x: 48, spread: 36, n: 4, r: 22 },
  { x: 210, spread: 28, n: 3, r: 18 },
  { x: 360, spread: 40, n: 5, r: 26 },
  { x: 560, spread: 30, n: 3, r: 20 },
];

export function steeplesIn(width) {
  const list = [];
  const tiles = Math.ceil(width / HORIZON_TILE);
  for (let tile = 0; tile < tiles; tile += 1) {
    for (const steeple of TILE_STEEPLES) {
      list.push({ ...steeple, x: steeple.x + tile * HORIZON_TILE });
    }
  }
  return list;
}

export const STEEPLE_PLAN = steeplesIn(1280);

export const LAMP_XS = [];
for (let x = 36; x < 1280; x += 210) LAMP_XS.push(x);

function mod(n, m) {
  return ((n % m) + m) % m;
}

function paintCanopy(pen, cx, cy, r, seed) {
  const rand = rng(seed >>> 0);
  const trunkH = Math.max(8, Math.round(r * 0.7));
  for (let i = 0; i < trunkH; i += 1) {
    pen.put(cx, cy + i, TRUNK);
    if (i < 4) pen.put(cx + 1, cy + i, [70, 42, 28]);
  }
  for (let dy = -r; dy <= Math.round(r * 0.35); dy += 1) {
    const span = Math.round(Math.sqrt(Math.max(0, r * r - dy * dy * 1.3)));
    for (let dx = -span; dx <= span; dx += 1) {
      if ((dx + dy + seed) % 5 === 0) continue;
      const leaf = LEAVES[Math.abs(dx * 3 + dy + Math.floor(rand() * 2)) % LEAVES.length];
      pen.put(cx + dx, cy + dy, leaf);
    }
  }
}

function paintBlock(pen, x, block, foot) {
  const top = foot - block.h;
  for (let y = top; y <= foot + 4; y += 1) {
    for (let dx = 0; dx < block.w; dx += 1) {
      const roof = y < top + 4;
      const edge = dx < 2 || dx > block.w - 3;
      pen.put(x + dx, y, roof ? ROOF : edge ? BRICK_DARK : BRICK);
    }
  }
}

// A church: square brick tower, a belfry with openings, then the spire.
// The spire is the short top. The tower is what you see.
function paintSteeple(pen, x, steeple, foot) {
  const half = steeple.half;
  const towerH = Math.round(steeple.height * 0.46);
  const belfryH = Math.max(8, Math.round(steeple.height * 0.22));
  const spireH = Math.max(10, steeple.height - towerH - belfryH);
  const towerTop = foot - towerH;
  for (let y = towerTop; y <= foot; y += 1) {
    for (let dx = -half; dx <= half; dx += 1) {
      const edge = Math.abs(dx) >= half - 1;
      pen.put(x + dx, y, edge ? BRICK_DARK : BRICK);
    }
  }
  const bh = Math.max(4, half - 2);
  const belfryTop = towerTop - belfryH;
  for (let y = belfryTop; y < towerTop; y += 1) {
    for (let dx = -bh; dx <= bh; dx += 1) {
      const open = Math.abs(dx) <= 1 && y > belfryTop + 2 && y < towerTop - 2;
      pen.put(x + dx, y, open ? NAVY : IVORY);
    }
  }
  for (let i = 0; i < spireH; i += 1) {
    const w = Math.max(0, Math.round(bh * (1 - i / spireH)));
    for (let dx = -w; dx <= w; dx += 1) pen.put(x + dx, belfryTop - i, dx > 0 ? IVORY_SHADE : IVORY);
  }
}

// Ivory highlight from the Boston palette. The body is that ivory a step
// deeper. The belly is a blue-grey, so the cloud has a cool underside
// instead of one flat oval. Dusk swaps the body for a wine tint. Night
// pulls every tone toward navy, or the clouds would outshine the stars.
const CLOUD_HI = [239, 234, 215];
const CLOUD_BODY = [214, 206, 188];
const CLOUD_WINE = [196, 160, 150];
const CLOUD_UNDER = [118, 138, 162];
const CLOUD_UNDER_WINE = [112, 90, 104];
const CLOUD_NAVY = [28, 36, 58];

// Four cumulus shapes, not one oval copied around. Each is a wide flat
// base plus lobes that stick up, so the top is lumpy and the bottom is
// not. Numbers are pixels at scale 1. paintCumulus multiplies them.
const CLOUD_SHAPES = [
  {
    base: { x: 0, y: 8, rx: 52, ry: 16 },
    lobes: [
      { x: -30, y: -2, r: 16 },
      { x: -8, y: -16, r: 20 },
      { x: 20, y: -6, r: 15 },
    ],
  },
  {
    base: { x: 0, y: 10, rx: 40, ry: 14 },
    lobes: [
      { x: -18, y: -10, r: 18 },
      { x: 8, y: -20, r: 16 },
      { x: 22, y: -2, r: 13 },
    ],
  },
  {
    base: { x: 0, y: 6, rx: 34, ry: 12 },
    lobes: [
      { x: -14, y: -8, r: 13 },
      { x: 12, y: -12, r: 14 },
    ],
  },
  {
    base: { x: 0, y: 8, rx: 64, ry: 14 },
    lobes: [
      { x: -42, y: -2, r: 13 },
      { x: -16, y: -12, r: 17 },
      { x: 12, y: -6, r: 15 },
      { x: 38, y: -4, r: 14 },
    ],
  },
];

function cloudPalette(light) {
  const stars = light.stars || 0;
  const night = stars >= 0.55;
  const dusk = !night && ((light.windowLight || 0) > 0.12 || stars > 0.08);
  const hi = CLOUD_HI;
  const body = dusk ? CLOUD_WINE : CLOUD_BODY;
  const under = dusk ? CLOUD_UNDER_WINE : CLOUD_UNDER;
  if (!night) return { hi, body, under };
  const mix = (color, t) => color.map((v, i) => Math.round(v + (CLOUD_NAVY[i] - v) * t));
  return { hi: mix(hi, 0.74), body: mix(body, 0.84), under: mix(under, 0.9) };
}

// A hard ellipse. The edge is the pixel where the radius ends. There is
// no blend into the sky, which is what kept the old ovals looking soft
// and flat when they were one color.
function fillEllipse(pen, cx, cy, rx, ry, color) {
  const rxi = Math.max(1, Math.round(rx));
  const ryi = Math.max(1, Math.round(ry));
  const cxr = Math.round(cx);
  const cyr = Math.round(cy);
  for (let dy = -ryi; dy <= ryi; dy += 1) {
    const half = Math.round(rxi * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ryi * ryi))));
    pen.span(cxr - half, cxr + half, cyr + dy, color);
  }
}

// Cumulus: paint the cool belly first, then the body sitting on it, then
// the lobes, then a small ivory cap on the top-left of each lobe. The
// caps are smaller than the lobes and shifted up-left, so they read as
// highlight and not as a second cloud.
function paintCumulus(pen, cx, cy, shape, scale, palette) {
  const s = Math.max(0.4, scale);
  const base = shape.base;
  fillEllipse(pen, cx + base.x * s, cy + base.y * s, base.rx * s, base.ry * s, palette.under);
  fillEllipse(
    pen,
    cx + base.x * s,
    cy + (base.y - 4) * s,
    base.rx * s * 0.94,
    Math.max(3, base.ry * s - 3),
    palette.body,
  );
  for (const lobe of shape.lobes) {
    const r = lobe.r * s;
    fillEllipse(pen, cx + lobe.x * s, cy + lobe.y * s, r, r * 0.92, palette.body);
    const hr = Math.max(2, r * 0.42);
    fillEllipse(pen, cx + (lobe.x - lobe.r * 0.22) * s, cy + (lobe.y - lobe.r * 0.28) * s, hr, hr, palette.hi);
  }
}

// One gull, a V of pixels. Not a mark. Night birds are dim so they are
// not a second set of stars.
function paintGull(pen, x, y, night) {
  const c = night ? [168, 176, 196] : [239, 234, 215];
  // Long enough that a phone, which shows this picture at about a third,
  // still reads a bird and not a speck.
  for (let i = 0; i < 7; i += 1) {
    const up = Math.floor(i / 2);
    pen.put(x - i, y - up, c);
    pen.put(x + i, y - up, c);
  }
}

// The rows above the picture are a flat fill. On a tall phone that fill
// is the whole top half. A gradient from navy (with a little wine) into
// the fall blue, plus a few cloud banks, is what keeps that half from
// reading as empty. The picture's own top row is left alone: the tests
// lock that color, and the shared sky already painted the gradient there.
function paintSky(pen, horizonY, light, originX) {
  const pictureTop = Math.max(0, horizonY - HORIZON_Y);
  const nightT = Math.min(1, Math.max(light.stars || 0, (light.windowLight || 0) * 0.6));
  const width = pen.width;
  if (pictureTop > 8) {
    const top = nightT > 0.4 ? [12, 16, 32] : [37, 48, 78];
    const wine = nightT > 0.4 ? [42, 28, 40] : [92, 58, 72];
    const low = nightT > 0.4 ? [37, 44, 69] : [126, 158, 190];
    for (let y = 0; y < pictureTop; y += 1) {
      const t = y / pictureTop;
      const lift = t < 0.28 ? t / 0.28 : 1;
      const base = top.map((v, i) => Math.round(v + (low[i] - v) * t));
      const color = base.map((v, i) => Math.round(v + (wine[i] - v) * (1 - lift) * 0.45));
      pen.span(0, width - 1, y, color);
    }
  }
  // Hand placed, not a lattice. A cloud every 220px on the same row
  // read as a grid of dashes. 1280 is wide enough that a phone shows
  // about one set. The four shapes take turns, so neighbors are not copies.
  const palette = cloudPalette(light);
  const layout = [
    { x: 40, frac: 0.14, variant: 0, scale: 1.7 },
    { x: 300, frac: 0.3, variant: 2, scale: 1.2 },
    { x: 540, frac: 0.1, variant: 1, scale: 1.45 },
    { x: 820, frac: 0.42, variant: 3, scale: 1.55 },
    { x: 1080, frac: 0.2, variant: 0, scale: 1.15 },
    { x: 160, frac: 0.58, variant: 1, scale: 1.5 },
    { x: 640, frac: 0.7, variant: 3, scale: 1.35 },
    { x: 960, frac: 0.52, variant: 2, scale: 1.05 },
    { x: 400, frac: 0.84, variant: 0, scale: 1.25 },
  ];
  const scene0 = originX;
  const scene1 = originX + width;
  const span = 1280;
  const first = Math.floor((scene0 - 160) / span);
  const last = Math.floor((scene1 + 160) / span);
  for (let tile = first; tile <= last; tile += 1) {
    for (const cloud of layout) {
      if (pictureTop < 9) continue;
      const cy = Math.round(pictureTop * cloud.frac);
      if (cy < 28 || cy > horizonY - 170) continue;
      paintCumulus(pen, tile * span + cloud.x - originX, cy, CLOUD_SHAPES[cloud.variant], cloud.scale, palette);
    }
  }
  // Just above the steeples. A desktop window shows this strip and not
  // the tall letterbox, so the clouds have to live here too. Smaller,
  // so a lobe does not cover a spire. The shore is painted after this,
  // and it wins where they overlap.
  const nearShore = [
    { x: 120, y: 162, variant: 2, scale: 0.7 },
    { x: 520, y: 154, variant: 0, scale: 0.78 },
    { x: 900, y: 168, variant: 1, scale: 0.66 },
    { x: 280, y: 174, variant: 3, scale: 0.58 },
  ];
  for (let tile = first; tile <= last; tile += 1) {
    for (const cloud of nearShore) {
      const cy = pictureTop + cloud.y;
      if (cy < 28 || cy > horizonY - 140) continue;
      paintCumulus(pen, tile * span + cloud.x - originX, cy, CLOUD_SHAPES[cloud.variant], cloud.scale, palette);
    }
  }
  const gulls = [
    [120, 0.18],
    [640, 0.33],
    [1040, 0.12],
    [360, 0.52],
  ];
  for (let tile = first; tile <= last; tile += 1) {
    for (const [gx, frac] of gulls) {
      const cy = pictureTop > 8 ? Math.round(pictureTop * frac) : 48 + Math.round(frac * 40);
      if (cy < 10 || cy > horizonY - 170) continue;
      paintGull(pen, tile * span + gx - originX, cy, nightT > 0.45);
    }
  }
  if (nightT > 0.45) {
    const moonX = 280 - originX;
    const moonY = (pictureTop > 8 ? Math.round(pictureTop * 0.2) : 36) + 8;
    if (moonY > 10 && moonY < horizonY - 180) {
      for (let dy = -7; dy <= 7; dy += 1) {
        const span = Math.round(Math.sqrt(Math.max(0, 49 - dy * dy)));
        for (let dx = -span; dx <= span; dx += 1) {
          if ((dx + 3) ** 2 + dy * dy < 28) continue;
          pen.put(moonX + dx, moonY + dy, [236, 232, 214]);
        }
      }
    }
    for (let y = 6; y < Math.min(horizonY - 170, pictureTop + 140); y += 1) {
      for (let x = 0; x < width; x += 1) {
        const scene = scene0 + x;
        const n = Math.abs(scene * 47 + y * 29) % 3200;
        if (n !== 4 && n !== 11) continue;
        pen.put(x, y, n === 4 ? [255, 250, 236] : [190, 198, 214]);
      }
    }
  }
}

function riverAt(scene, y) {
  const ripple = mod(scene * 3 + y * 5, RIPPLE);
  let color = RIVER;
  if (ripple < 3) color = RIVER_DARK;
  else if (ripple > 12) color = RIVER_LIT;
  // A harbor swell. Sine is 0 at both ends of the tile, so the join
  // is the same blue as the next tile's start.
  const phase = mod(scene, HORIZON_TILE) / HORIZON_TILE;
  const swell = Math.sin(phase * Math.PI);
  if (swell > 0.2) {
    const t = (swell - 0.2) * 0.35;
    color = color.map((v, i) => Math.round(v + ([150, 176, 186][i] - v) * t));
  }
  return color;
}

// originX is the scene x at pen x = 0. The picture passes 0. The wide
// backdrop passes a negative origin so the columns past the picture
// continue the same tiles.
export function paintHorizon(pen, horizonY, light, originX = 0) {
  paintSky(pen, horizonY, light, originX);
  const base = horizonY - 1;
  const foot = base - SHORE_LIFT;
  const width = pen.width;
  const scene0 = originX;
  const scene1 = originX + width;
  const { top: y0, bottom: y1 } = riverRows(horizonY);

  // A mud line under the whole shore, then the buildings and trees on
  // top of it. The water is painted last and covers anything that crosses
  // the bank, so a trunk ends at the river instead of showing through it.
  for (let y = foot - 3; y <= foot; y += 1) pen.span(0, width - 1, y, BANK);

  const firstTile = Math.floor((scene0 - 80) / HORIZON_TILE);
  const lastTile = Math.floor((scene1 + 80) / HORIZON_TILE);
  for (let tile = firstTile; tile <= lastTile; tile += 1) {
    const origin = tile * HORIZON_TILE;
    for (const block of TILE_BLOCKS) paintBlock(pen, origin + block.x - originX, block, foot);
    for (const steeple of TILE_STEEPLES) {
      paintSteeple(pen, origin + steeple.x - originX, steeple, foot - 8);
    }
    for (const grove of TILE_GROVES) {
      for (let i = 0; i < grove.n; i += 1) {
        const ox = Math.round(((i - (grove.n - 1) / 2) * grove.spread) / grove.n);
        const scene = origin + grove.x + ox;
        const r = grove.r - (i % 2) * 4;
        paintCanopy(pen, scene - originX, foot - 6, r, scene * 17 + i);
        // The second crown used to sit below the old floating band, in
        // the gap that became the green strip. Both crowns now meet the
        // same bank. A lower one would land in the dry ground, or in the
        // water, and read as a tree standing under the river.
        paintCanopy(pen, scene - originX + 8, foot - 2, Math.max(12, r - 6), scene * 9 + 3);
      }
    }
  }

  for (let y = y0; y <= y1; y += 1) {
    for (let x = 0; x < width; x += 1) pen.put(x, y, riverAt(scene0 + x, y));
  }

  const night = Math.min(1, Math.max(light.stars || 0, light.windowLight || 0));
  if (night >= 0.45) {
    const lampY = base - LAMP_ABOVE_BASE;
    const first = Math.floor((scene0 - 36) / 210) * 210 + 36;
    for (let scene = first; scene < scene1 + 4; scene += 210) {
      const x = scene - originX;
      pen.put(x, lampY, NAVY);
      pen.put(x, lampY - 1, NAVY);
      pen.put(x, lampY - 3, LAMP);
      pen.put(x - 1, lampY - 3, LAMP_HOT);
      pen.put(x + 1, lampY - 3, LAMP);
      pen.put(x, lampY - 4, LAMP_HOT);
    }
  }
}

export function drawSkyline(pen, horizonY, light) {
  paintHorizon(pen, horizonY, light, 0);
}

export function extendHorizon(pen, horizonY, light, originX) {
  paintHorizon(pen, horizonY, light, originX);
}
