// Boston's horizon, painted into the backdrop.
//
// Denver's horizon is a long snowy ridge. Tokyo's is a faded row of
// temples. Flagstaff's is a volcanic pair. This is none of those. Boston
// looks across the Charles at fall trees, a low colonial town, and white
// steeples, with a soft harbor along the shore.
//
// The painter uses picture pixels, not project() and not pen.box(). A lot
// moves when the view turns, and at 90° and 270° an ordinary building
// sprite is mirrored. The river and the steeples must not do either. The
// backdrop is pinned: drawSkyline does not take a view quarter, and
// extendHorizon does not either. Turning the city leaves the shore where
// it was.
//
// The picture is 1280 wide. A wide window is wider than that, and the
// extra columns used to repeat one edge pixel, so the river stopped and
// the sides were a flat strip. The shore is one tile, repeated. The same
// formula fills the picture and the columns past its edges, so a phone
// and a desktop meet the river at both sides of the viewport.
//
// The shore is lifted above the ground line. The city's back roofs used
// to cover a band that sat on the horizon, and on a phone that band was
// only a few pixels of sky. The spires and the river now sit in the sky
// above those roofs. The prairie under the diamond stays dry. A blue fill
// there is the lake that tore when the city zoomed.
//
// Nothing here is a word, a team mark, a race banner, or a gold dome.
// The steeples are plain colonial spires. The lamps come on only at night.

import { rng } from "../pixelPen";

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

const MAPLE = [
  [176, 64, 48],
  [196, 112, 48],
  [210, 164, 64],
  [55, 79, 47],
];

// One repeat of the shore. 1280 is two tiles, so the picture meets itself
// at the seam. Wider screens keep counting tiles in both directions.
export const HORIZON_TILE = 640;

// Pixels between the ground line and the feet of the steeples. The lift
// is what puts the river above the back roofs instead of behind them.
export const SHORE_LIFT = 48;

// Pixels above the ground line. The band stays in the sky picture.
export const RIVER_BAND = { top: 118, bottom: 42 };

// Where the gas lamps sit, in pixels above the ground line. Above the
// river, so a roof does not hide them, and off at noon.
export const LAMP_ABOVE_BASE = 128;

// Positions inside one tile. oldNorth is the tall one. The picture shows
// each of these twice, once per tile.
export const TILE_STEEPLES = [
  { id: "parkStreet", x: 80, height: 180, half: 7 },
  { id: "oldNorth", x: 270, height: 240, half: 6 },
  { id: "kingsChapel", x: 500, height: 150, half: 8 },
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
for (let x = 48; x < 1280; x += 160) LAMP_XS.push(x);

function mod(n, m) {
  return ((n % m) + m) % m;
}

function paintMaple(pen, cx, cy, r, seed) {
  const rand = rng(seed);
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

function paintSteeple(pen, x, steeple, foot) {
  const tip = foot - steeple.height;
  const skirt = steeple.half + 14;
  const skirtTop = foot - 18;
  for (let y = skirtTop; y <= foot; y += 1) {
    for (let dx = -skirt; dx <= skirt; dx += 1) {
      if ((dx + y) % 5 === 0) continue;
      pen.put(x + dx, y, (dx + y) % 2 === 0 ? BRICK : BRICK_DARK);
    }
  }
  const towerTop = tip + 28;
  for (let y = towerTop; y < skirtTop; y += 1) {
    for (let dx = -steeple.half; dx <= steeple.half; dx += 1) {
      const edge = Math.abs(dx) >= steeple.half - 1;
      pen.put(x + dx, y, edge ? IVORY_SHADE : IVORY);
    }
  }
  // Two dark openings. Holes in the tower, not the lanterns on the close
  // landmark, and not a word.
  const belfry = towerTop + 12;
  pen.put(x - 2, belfry, NAVY);
  pen.put(x - 2, belfry + 1, NAVY);
  pen.put(x + 2, belfry, NAVY);
  pen.put(x + 2, belfry + 1, NAVY);
  for (let i = 0; i < 28; i += 1) {
    const w = Math.max(0, steeple.half - Math.floor((i * (steeple.half + 1)) / 28));
    for (let dx = -w; dx <= w; dx += 1) pen.put(x + dx, towerTop - i, dx > 0 ? IVORY_SHADE : IVORY);
  }
}

// originX is the scene x at pen x = 0. The picture passes 0. The wide
// backdrop passes a negative origin so the columns left of the picture
// continue the same tiles.
export function paintHorizon(pen, horizonY, light, originX = 0) {
  const base = horizonY - 1;
  const foot = base - SHORE_LIFT;
  const width = pen.width;
  const scene0 = originX;
  const scene1 = originX + width;

  const y0 = base - RIVER_BAND.top;
  const y1 = base - RIVER_BAND.bottom;
  for (let y = y0; y <= y1; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const scene = scene0 + x;
      const wave = (scene + y * 3) % 9 === 0;
      if ((scene + y) % 11 === 0) continue;
      pen.put(x, y, wave ? RIVER_DARK : RIVER);
    }
  }

  // A harbor bulge in each tile, faded out before the tile edge so the
  // next tile's river meets it. A harbor only on the right of the 1280
  // picture is what left a cut-off shore on a wide window.
  for (let x = 0; x < width; x += 1) {
    const phase = mod(scene0 + x, HORIZON_TILE);
    const dist = Math.abs(phase - 470);
    if (dist > 120) continue;
    const extra = Math.round((1 - dist / 120) * 16);
    for (let dy = 1; dy <= extra; dy += 1) {
      if ((phase + dy) % 3 === 0) continue;
      pen.put(x, y1 + dy, dy > extra - 5 ? HARBOR_DEEP : HARBOR);
    }
  }

  const firstTile = Math.floor((scene0 - 40) / HORIZON_TILE);
  const lastTile = Math.floor((scene1 + 40) / HORIZON_TILE);
  for (let tile = firstTile; tile <= lastTile; tile += 1) {
    for (const steeple of TILE_STEEPLES) {
      const scene = tile * HORIZON_TILE + steeple.x;
      paintSteeple(pen, scene - originX, steeple, foot);
    }
    const deckScene = tile * HORIZON_TILE + 300;
    const deck = deckScene - originX;
    const deckY = y1 - 4;
    for (let dx = 0; dx < 120; dx += 1) {
      pen.put(deck + dx, deckY, GRANITE);
      pen.put(deck + dx, deckY + 1, [140, 136, 128]);
    }
    for (let i = 0; i < 8; i += 1) {
      pen.put(deck + 16, deckY + i, GRANITE);
      pen.put(deck + 96, deckY + i, GRANITE);
    }
  }

  // Trees use the scene x as the seed, so a tile past the edge grows the
  // same maple the picture would have grown there.
  const tree0 = Math.floor((scene0 - 16) / 24) * 24;
  for (let scene = tree0; scene < scene1 + 16; scene += 24) {
    const tall = mod(scene, 48) < 24;
    const penX = scene - originX;
    paintMaple(pen, penX, y0 - (tall ? 10 : 4), tall ? 9 : 6, scene * 3 + 1);
    paintMaple(pen, penX + 12, y1 + (tall ? 8 : 14), tall ? 8 : 6, scene * 5 + 9);
  }

  const night = Math.min(1, Math.max(light.stars || 0, light.windowLight || 0));
  if (night >= 0.45) {
    const lampY = base - LAMP_ABOVE_BASE;
    const first = Math.floor((scene0 - 48) / 160) * 160 + 48;
    for (let scene = first; scene < scene1 + 4; scene += 160) {
      const x = scene - originX;
      pen.put(x, lampY, NAVY);
      pen.put(x, lampY - 1, NAVY);
      pen.put(x, lampY - 2, NAVY);
      pen.put(x, lampY - 4, LAMP);
      pen.put(x - 1, lampY - 4, LAMP_HOT);
      pen.put(x + 1, lampY - 4, LAMP);
      pen.put(x, lampY - 5, LAMP_HOT);
    }
  }
}

export function drawSkyline(pen, horizonY, light) {
  paintHorizon(pen, horizonY, light, 0);
}

// The wide backdrop calls this with the scene x of the pen's left edge.
// Negative means columns that sit past the picture, still the same tiles.
export function extendHorizon(pen, horizonY, light, originX) {
  paintHorizon(pen, horizonY, light, originX);
}
