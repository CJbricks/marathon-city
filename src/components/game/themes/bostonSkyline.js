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
// The trees are canopies, not one-pixel dots. Nothing here is a word, a
// team mark, a race banner, or a gold dome. The lamps come on only at night.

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

const LEAVES = [WINE, BRICK, ORANGE, GOLD, BRICK_DARK];

// One repeat of the shore. 1280 is two tiles. The ripple period below
// divides this, which is what keeps the water continuous at the join.
export const HORIZON_TILE = 640;
const RIPPLE = 16;

// How far the church feet sit above the ground line. Small on purpose.
// A tall lift put the spires in the middle of the sky and left a field
// of sand between the shore and the city.
export const SHORE_LIFT = 58;

// The river, in pixels above the ground line. It starts just below the
// church feet, so the towers stand on the far bank and the water is in
// front of them. It stays in the sky picture.
export const RIVER_BAND = { top: 54, bottom: 18 };

export const LAMP_ABOVE_BASE = 66;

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

const CLOUD_IVORY = [236, 228, 210];
const CLOUD_WARM = [214, 176, 164];
const CLOUD_GOLD = [230, 196, 92];
const CLOUD_NIGHT = [52, 60, 88];

// A puffy cloud, with holes so it stays a cluster of pixels. cx is a pen x.
function paintCloud(pen, cx, cy, rx, ry, color) {
  for (let dy = -ry; dy <= ry; dy += 1) {
    const span = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry || 1))));
    for (let dx = -span; dx <= span; dx += 1) pen.put(cx + dx, cy + dy, color);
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
  // about one set.
  const dayCloud = {
    ivory: CLOUD_IVORY,
    warm: CLOUD_WARM,
    gold: CLOUD_GOLD,
  };
  const puff = nightT > 0.4 ? () => CLOUD_NIGHT : (kind) => dayCloud[kind];
  const layout = [
    { x: 40, frac: 0.12, rx: 110, ry: 18, kind: "ivory" },
    { x: 280, frac: 0.28, rx: 70, ry: 12, kind: "warm" },
    { x: 520, frac: 0.08, rx: 84, ry: 14, kind: "ivory" },
    { x: 760, frac: 0.4, rx: 130, ry: 20, kind: "warm" },
    { x: 1040, frac: 0.18, rx: 90, ry: 15, kind: "gold" },
    { x: 180, frac: 0.55, rx: 96, ry: 16, kind: "ivory" },
    { x: 620, frac: 0.68, rx: 120, ry: 18, kind: "warm" },
    { x: 940, frac: 0.5, rx: 64, ry: 11, kind: "gold" },
    { x: 360, frac: 0.82, rx: 100, ry: 14, kind: "ivory" },
  ];
  const scene0 = originX;
  const scene1 = originX + width;
  const span = 1280;
  const first = Math.floor((scene0 - 80) / span);
  const last = Math.floor((scene1 + 80) / span);
  for (let tile = first; tile <= last; tile += 1) {
    for (const cloud of layout) {
      if (pictureTop < 9) continue;
      const cy = Math.round(pictureTop * cloud.frac);
      if (cy < 8 || cy > horizonY - 160) continue;
      paintCloud(pen, tile * span + cloud.x - originX, cy, cloud.rx, cloud.ry, puff(cloud.kind));
    }
  }
  // Just above the steeples. A desktop window shows this strip and not
  // the tall letterbox, so the clouds have to live here too.
  const nearShore = [
    { x: 140, y: 150, rx: 90, ry: 10, kind: "ivory" },
    { x: 560, y: 132, rx: 60, ry: 8, kind: "warm" },
    { x: 960, y: 162, rx: 80, ry: 9, kind: "gold" },
    { x: 340, y: 172, rx: 48, ry: 7, kind: "ivory" },
  ];
  for (let tile = first; tile <= last; tile += 1) {
    for (const cloud of nearShore) {
      const cy = pictureTop + cloud.y;
      if (cy < 8 || cy > horizonY - 150) continue;
      paintCloud(pen, tile * span + cloud.x - originX, cy, cloud.rx, cloud.ry, puff(cloud.kind));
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
  const y0 = base - RIVER_BAND.top;
  const y1 = base - RIVER_BAND.bottom;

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
        paintCanopy(pen, scene - originX + 8, y1 + 10, Math.max(12, r - 6), scene * 9 + 3);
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
