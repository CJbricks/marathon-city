// Flagstaff's colors and silhouettes.
//
// The mile rules are still the ones in rules.js. This file only changes
// what a slot looks like, and what we call it. A 100-mile landmark is
// still the unionStation slot. Here that slot is the Historic Flagstaff
// Depot, not Union Station. The save stores the slot key. The labels map
// below is the Flagstaff name for that key, so a tap popup can read the
// real name without a second table.
//
// The palette is the high country: ponderosa green, red sandstone, dark
// sky navy, neon amber, and basalt. Nothing in this file draws a school
// mark, a race wordmark, or a Route 66 shield. The amber blade on the
// Monte Vista is a blank sign. The arch at Heritage Square is a plain
// finish arch. The Skydome is a wooden dome with no letters on it.
//
// What should still be obvious when the whole city fits on a phone:
//   cabins are A-frames of wood and volcanic stone, motels wear a neon
//   band and a motor-court canopy, mid-rises are red sandstone, the tall
//   buildings are timber-and-stone lodges (not glass), the depot is a low
//   brick station, Lowell is a white dome, the Riordan house is logs on
//   stone, the Weatherford has a corner turret, the Monte Vista has a
//   tall blade, and the peaks behind the city are a tight volcanic pair
//   rather than a long blue range. There is no water under the city.

import { labelsFor } from "../../../lib/landmarkNames.js";
import { hex, mix, mul, pick, rng } from "../pixelPen";
import { STORY, project } from "../sceneLayout";
import { drawSkyline, extendHorizon } from "./flagstaffSkyline";

const SANDSTONE = hex("#c45c3a");
const SANDSTONE_DEEP = hex("#8e3e28");
const NAVY = hex("#0c1422");
const NEON = hex("#f4a030");
const NEON_DIM = hex("#b56a18");
const BASALT = hex("#3a3634");
const BASALT_LIT = hex("#5c554e");
const PINE = hex("#1e3d28");
const PINE_LIT = hex("#4e9658");
const WOOD = hex("#7a5230");
const WOOD_DARK = hex("#4a3018");
const SHAKE = hex("#6a5038");
const SHAKE_DARK = hex("#3e2e22");
const LOG = hex("#8b5a32");
const CREAM = hex("#f3ead8");
const WINDOW = hex("#2c241c");
const LIT = hex("#ffd090");
const PATH = hex("#e6d2b0");
const MESA = hex("#c6b06a");
const MESA_LIT = hex("#d8c484");
const LAWN = hex("#3f6a3a");
const LAWN_LIT = hex("#5a8a48");
const DIRT = hex("#c4a574");

const GROUND = {
  far: "#3d4a38",
  mid: "#6a5344",
  // Sandstone dust under the lots. It is warm on purpose. A blue near
  // color reads as a lake, and a lake under this city would tear the same
  // way Austin's ribbon did: the ground zooms and the pinned peaks do not.
  near: "#c4a882",
  farUntil: 20,
  midUntil: 72,
};

const MOUNTAINS = {
  // Unused by the skyline painter. Kept so a caller that only reads colors
  // still finds a mountain object. drawHorizon paints the San Francisco
  // Peaks instead of the seven-peak ridge these numbers would have made.
  rock: "#6a4034",
  rockShade: "#3a3634",
  snow: "#ffffff",
  snowShade: "#e4e8ee",
  foothill: "#1e3d28",
  foothillShade: "#14281c",
  snowline: 400,
  main: { seed: 4, hmin: 8, hmax: 24 },
  foothills: { seed: 8, hmin: 4, hmax: 12 },
};

// Names a person would say, keyed by the slot the simulator already uses.
// Drawing code matches the slot (or the Denver quest name). The landmark
// names come from landmarkNames.js, which is also what the tap card
// reads, so the two cannot drift. Parks and side quests do not open a
// card. They stay in this map only.
export const FLAGSTAFF_LABELS = {
  ...labelsFor("Flagstaff"),
  "Cherry Creek Trail": "Arizona Trail",
  "Denver Zoo": "Museum of Northern Arizona",
  "Denver Botanic Gardens": "The Arboretum at Flagstaff",
  "Big Blue Bear": "Babbitt Brothers Building",
  "Denver Athletic Club": "Orpheum Theater",
  "Cheesman Park": "Buffalo Park",
  "Washington Park": "Thorpe Park",
  "City Park": "Wheeler Park",
  "Coors Field": "Fort Tuthill",
  "Ball Arena": "Schultz Pass",
  "Empower Field at Mile High": "Elden Lookout Trail",
  "Confluence Park bridge": "Aspen Avenue",
  "16th Street Mall": "South Beaver Street",
  "Red Rocks Amphitheatre": "Walnut Canyon",
};

function lamp(t, k, variant, chance, night) {
  if (!night || chance <= 0) return false;
  const n = Math.abs((t * 17 + k * 13 + (variant | 0) * 9) % 100);
  return n < chance * 100;
}

function punchedWindow(side, t, k, night, variant, trim, chance) {
  const row = k % STORY;
  const col = t % 4;
  if (row === 0 || col === 0 || col === 3) return null;
  if (row === 1 || row === STORY - 1 || col === 1) return trim;
  if (lamp(t, k, variant, chance, night)) return LIT;
  return side === "L" ? WINDOW : mix(WINDOW, 0.8);
}

function builtHeight(b, minStories) {
  const stories = b.status === "complete" ? b.targetStories : Math.max(0.35, b.storiesBuilt);
  return Math.max(STORY * minStories, Math.round(stories * STORY));
}

// A ponderosa, not a round bush. The shared tree() fills a ball from the
// ground. A first try stacked dark #1e3d28 over most of the crown, and at
// phone size that dark green read as brown, with only a speck of highlight
// left. The interior of each layer is a lighter needle green so the tree
// stays green when the city is fit on a phone. The left edge is the real
// ponderosa green, the right edge is the highlight, and each layer is
// narrower than the one under it. The trunk is reddish brown and bare.
// `big` is a park tree. The yard tree is narrower, so a cabin still owns
// the lot, but it is still taller than it is wide.
function ponderosa(pen, x, y, big) {
  const trunk = hex("#8a4528");
  const shade = hex("#1e3d28");
  const body = hex("#3d8f4c");
  const lit = hex("#9ed68a");
  const trunkH = big ? 16 : 12;
  for (let i = 0; i < trunkH; i += 1) pen.put(x, y - i, trunk);
  const layers = big ? [6, 5, 4, 4, 3, 2, 1] : [4, 3, 3, 2, 1];
  let cursor = y - trunkH + 4;
  for (const w of layers) {
    const rows = w + 2;
    for (let dy = 0; dy < rows; dy += 1) {
      const span = Math.max(0, w - dy);
      for (let dx = -span; dx <= span; dx += 1) {
        const color = dx === -span ? shade : dx === span ? lit : body;
        pen.put(x + dx, cursor - dy, color);
      }
    }
    cursor -= rows - 1;
  }
}

function shakeRoof(pen, u0, v0, u1, v1, z, rh) {
  pen.gable(u0, v0, u1, v1, z, rh, SHAKE);
  const [cx, cy] = project((u0 + u1) / 2, (v0 + v1) / 2, z + rh);
  pen.fillRect(cx - 3, cy - 1, 7, 2, SHAKE_DARK);
}

// Two or three runs. The roof is the silhouette: a steep shake A-frame
// on a stone foundation, with one ponderosa in the yard. A flat roof here
// would be a rowhouse from another city.
function drawCabin(pen, b, ambient, night) {
  const rand = rng(b.variant || b.id * 97 || 1);
  const h = builtHeight(b, 1);
  const stone = mul(hex(pick(rand, ["#3a3634", "#4a403c", "#2e2a28"])), ambient);
  const wood = mul(hex(pick(rand, ["#7a5230", "#6b4428", "#8b5a32"])), ambient);
  const u0 = b.x + 0.2;
  const v0 = b.y + 0.22;
  const u1 = b.x + 0.8;
  const v1 = b.y + 0.78;
  const foundation = Math.min(6, h);
  pen.box(u0, v0, u1, v1, 0, foundation, stone);
  if (h > foundation) {
    pen.box(u0 + 0.04, v0 + 0.04, u1 - 0.04, v1 - 0.04, foundation, h - foundation, wood);
  }
  pen.windows(u0, v0, u1, v1, h, (side, t, n, k) => {
    if (k >= h - 1 || t <= 1 || t >= n - 2) return null;
    if (k < foundation) return k % 2 === 0 ? BASALT_LIT : null;
    if (t % 5 === 2 && k > foundation + 1 && k < h - 2) {
      return lamp(t, k, b.variant, 0.4, night) ? LIT : CREAM;
    }
    return null;
  });
  shakeRoof(pen, u0 - 0.12, v0 - 0.08, u1 + 0.12, v1 + 0.08, h, Math.max(22, h + 10));
  const [tx, ty] = project(b.x + 0.12, b.y + 0.88);
  ponderosa(pen, tx, ty, false);
}

// Four to six runs. A Route 66 motel: brick, a neon band, and a canopy
// over the motor court. The band is painted in screen pixels so the amber
// stays amber. A box would shade it down to brown, and the sign would
// disappear into the brick. There is no shield on the canopy.
function drawMotel(pen, b, ambient, night) {
  const rand = rng(b.variant || b.id * 17 || 1);
  const h = builtHeight(b, 2);
  const wall = mul(hex(pick(rand, ["#c45c3a", "#a84830", "#d0c2b0"])), ambient);
  const u0 = b.x + 0.08;
  const v0 = b.y + 0.12;
  const u1 = b.x + 0.92;
  const v1 = b.y + 0.78;
  const shopTop = STORY + 6;
  pen.box(u0, v0, u1, v1, 0, h, wall);
  pen.windows(u0, v0, u1, v1, h, (side, t, n, k) => {
    if (t <= 0 || t >= n - 1 || k >= h - 1) return null;
    if (k <= shopTop) {
      if (k >= shopTop - 2) return night ? NEON : NEON_DIM;
      return side === "L" ? CREAM : hex("#e4d4c0");
    }
    return punchedWindow(side, t, k, night, b.variant, mix(wall, 1.05), 0.4);
  });
  pen.box(u0, v1 - 0.08, u1, v1 + 0.28, shopTop - 4, 4, night ? WOOD : WOOD_DARK);
  const [nx, ny] = project(b.x + 0.5, b.y + 0.92, shopTop);
  pen.fillRect(nx - 18, ny, 36, 3, night ? hex("#ffc45a") : NEON);
  pen.fillRect(nx - 18, ny + 3, 36, 1, NEON_DIM);
}

// Eight to twelve runs. Red sandstone and brick, with punched openings.
// A glass curtain wall would be a downtown tower from another city.
function drawSandstone(pen, b, ambient, night) {
  const rand = rng(b.variant || b.id * 13 || 1);
  const h = builtHeight(b, 1);
  const wall = mul(hex(pick(rand, ["#c45c3a", "#b85034", "#a84830"])), ambient);
  const u0 = b.x + 0.12;
  const v0 = b.y + 0.12;
  const u1 = b.x + 0.88;
  const v1 = b.y + 0.88;
  pen.box(u0, v0, u1, v1, 0, h, wall);
  pen.windows(u0, v0, u1, v1, h, (side, t, n, k) => {
    if (t <= 0 || t >= n - 1 || k >= h - 1 || k < 1) return null;
    if (k % STORY === 0) return mix(SANDSTONE_DEEP, side === "L" ? 1 : 0.85);
    return punchedWindow(side, t, k, night, b.variant, mix(wall, 0.85), 0.28);
  });
  pen.box(u0, v0, u1, v1, h, 3, SANDSTONE_DEEP);
}

function lodgeWindows(pen, u0, v0, u1, v1, h, base, night, variant) {
  pen.windows(u0, v0, u1, v1, h, (side, t, n, k) => {
    if (t <= 0 || t >= n - 1 || k < 1 || k >= h - 1) return null;
    if (k % STORY === 0) return mix(base, side === "L" ? 0.82 : 0.62);
    if (t % 4 === 0) return mix(WOOD_DARK, 0.9);
    if (lamp(t, k, variant, 0.24, night)) return LIT;
    return side === "L" ? WINDOW : mix(WINDOW, 0.75);
  });
}

// Twenty to thirty runs. Three lodge silhouettes, picked from the
// variant so a block is not three copies of one tower. All three are
// timber and stone. None of them is a glass shaft.
function drawLodge(pen, b, ambient, night) {
  const kind = Math.abs(b.variant | 0) % 3;
  if (kind === 0) drawStoneLodge(pen, b, ambient, night);
  else if (kind === 1) drawSetbackLodge(pen, b, ambient, night);
  else drawTimberCrown(pen, b, ambient, night);
}

function drawStoneLodge(pen, b, ambient, night) {
  const h = builtHeight(b, 1);
  const stone = mul(BASALT_LIT, ambient);
  const u0 = b.x + 0.18;
  const v0 = b.y + 0.16;
  const u1 = b.x + 0.82;
  const v1 = b.y + 0.84;
  pen.box(u0, v0, u1, v1, 0, Math.round(h * 0.45), stone);
  pen.box(u0 + 0.04, v0 + 0.04, u1 - 0.04, v1 - 0.04, Math.round(h * 0.45), h - Math.round(h * 0.45), mul(WOOD, ambient));
  lodgeWindows(pen, u0, v0, u1, v1, h, stone, night, b.variant);
  shakeRoof(pen, u0 - 0.04, v0 - 0.02, u1 + 0.04, v1 + 0.02, h, 14);
}

function drawSetbackLodge(pen, b, ambient, night) {
  const h = builtHeight(b, 1);
  const stone = mul(hex("#5c4034"), ambient);
  const steps = [
    [0.1, 0.12, 0.9, 0.9],
    [0.18, 0.2, 0.82, 0.8],
    [0.28, 0.28, 0.72, 0.7],
  ];
  const stepH = Math.max(STORY * 3, Math.floor(h / steps.length));
  let z = 0;
  for (let i = 0; i < steps.length && z < h; i += 1) {
    const [du, dv, eu, ev] = steps[i];
    const hh = Math.min(stepH, h - z);
    const wall = i === 0 ? stone : mul(WOOD, ambient);
    pen.box(b.x + du, b.y + dv, b.x + eu, b.y + ev, z, hh, wall);
    lodgeWindows(pen, b.x + du, b.y + dv, b.x + eu, b.y + ev, hh, wall, night, b.variant + i);
    z += hh;
  }
  shakeRoof(pen, b.x + 0.26, b.y + 0.26, b.x + 0.74, b.y + 0.72, h, 12);
}

function drawTimberCrown(pen, b, ambient, night) {
  const h = builtHeight(b, 1);
  const shaft = mul(hex("#6a4034"), ambient);
  const u0 = b.x + 0.28;
  const v0 = b.y + 0.24;
  const u1 = b.x + 0.72;
  const v1 = b.y + 0.72;
  pen.box(u0, v0, u1, v1, 0, h, shaft);
  lodgeWindows(pen, u0, v0, u1, v1, h, shaft, night, b.variant);
  pen.box(b.x + 0.34, b.y + 0.3, b.x + 0.66, b.y + 0.64, h, 8, mul(WOOD, ambient));
  shakeRoof(pen, b.x + 0.3, b.y + 0.26, b.x + 0.7, b.y + 0.68, h + 8, 16);
}

// A sandstone civic block. The banner is ponderosa cloth with one amber
// bar. A shield, a seal, or a word on that cloth would be a logo.
function drawState(pen, b, ambient, night) {
  const h = builtHeight(b, 1);
  const wall = mul(SANDSTONE, ambient);
  const u0 = b.x + 0.1;
  const v0 = b.y + 0.12;
  const u1 = b.x + 0.9;
  const v1 = b.y + 0.9;
  pen.box(u0, v0, u1, v1, 0, h, wall);
  pen.windows(u0, v0, u1, v1, h, (side, t, n, k) => {
    if (t <= 0 || t >= n - 1 || k >= h - 2) return null;
    if (t % 5 === 1) return mix(wall, 1.08);
    return punchedWindow(side, t, k, night, b.variant, mix(wall, 0.8), 0.16);
  });
  pen.box(u0, v0, u1, v1, h, 3, SANDSTONE_DEEP);
  const [cx, cy] = project(b.x + 0.62, b.y + 0.3, h + 3);
  for (let i = 0; i < 12; i += 1) pen.put(cx, cy - i, CREAM);
  for (let i = 0; i < 8; i += 1) {
    pen.put(cx + 1 + i, cy - 12, PINE);
    pen.put(cx + 1 + i, cy - 11, i > 1 && i < 6 ? NEON : PINE);
    pen.put(cx + 1 + i, cy - 10, PINE);
  }
}

function drawMuseum(pen, b, ambient) {
  const h = builtHeight(b, 2);
  const wall = mul(BASALT_LIT, ambient);
  const u0 = b.x + 0.1;
  const v0 = b.y + 0.16;
  const u1 = b.x + 0.9;
  const v1 = b.y + 0.88;
  pen.box(u0, v0, u1, v1, 0, h, wall);
  pen.windows(u0, v0, u1, v1, h, (side, t, n, k) => {
    if (t <= 1 || t >= n - 1) return null;
    if (k > 4 && k < h - 4 && t % 4 !== 0) return side === "L" ? CREAM : hex("#e4d4c0");
    return null;
  });
  shakeRoof(pen, u0 - 0.04, v0 - 0.02, u1 + 0.04, v1 + 0.02, h, 10);
}

// The capitol slot. It is a building, so a quarter turn mirrors it with
// the houses. The balcony runs the full front and the turret sits on a
// corner, so the flipped drawing is still a brick hotel with a turret.
// It is not a gold dome.
function drawWeatherford(pen, b, ambient, night) {
  const h = builtHeight(b, 2);
  const brick = mul(SANDSTONE, ambient);
  const u0 = b.x + 0.08;
  const v0 = b.y + 0.14;
  const u1 = b.x + 0.78;
  const v1 = b.y + 0.86;
  pen.box(u0, v0, u1, v1, 0, h, brick);
  pen.windows(u0, v0, u1, v1, h, (side, t, n, k) => {
    if (t <= 1 || t >= n - 2 || k < 2 || k > h - 3) return null;
    if (k % STORY === 0) return SANDSTONE_DEEP;
    return punchedWindow(side, t, k, night, b.variant, mix(brick, 0.9), 0.3);
  });
  const balcony = Math.max(10, Math.round(h * 0.42));
  pen.box(u0 - 0.02, v0, u1 + 0.02, v1 + 0.1, balcony, 3, CREAM);
  pen.box(b.x + 0.62, b.y + 0.16, b.x + 0.94, b.y + 0.52, 0, h + 18, brick);
  pen.windows(b.x + 0.62, b.y + 0.16, b.x + 0.94, b.y + 0.52, h + 18, (side, t, n, k) => {
    if (t <= 0 || t >= n - 1 || k < 4 || k % 6 === 0) return null;
    if (lamp(t, k, 3, 0.25, night)) return LIT;
    return side === "R" ? SANDSTONE : SANDSTONE_DEEP;
  });
  const [tx, ty] = project(b.x + 0.78, b.y + 0.34, h + 18);
  pen.dome(tx, ty, 7, SANDSTONE_DEEP);
}

function drawBuilding(pen, b, ambient, night) {
  if (b.type === "capitol") {
    drawWeatherford(pen, b, ambient, night);
    return;
  }
  if (b.type === "rowhouse") {
    drawCabin(pen, b, ambient, night);
    return;
  }
  if (b.type === "mixeduse") {
    drawMotel(pen, b, ambient, night);
    return;
  }
  if (b.type === "office") {
    drawSandstone(pen, b, ambient, night);
    return;
  }
  if (b.type === "skyscraper") {
    drawLodge(pen, b, ambient, night);
    return;
  }
  if (b.type === "state") {
    drawState(pen, b, ambient, night);
    return;
  }
  if (b.type === "museum") {
    drawMuseum(pen, b, ambient);
    return;
  }
  drawSandstone(pen, b, ambient, night);
}

// 1926 Santa Fe depot. A long, low hall of brick and stone, a shake roof,
// and a platform canopy. The clock is a light disc. A shield on the
// platform would be the Route 66 mark this theme does not draw.
function drawDepot(pen, l, ambient) {
  const x = l.x;
  const y = l.y;
  const brick = mul(SANDSTONE, ambient);
  const stone = mul(BASALT_LIT, ambient);
  const u0 = x + 0.06;
  const v0 = y + 0.28;
  const u1 = x + 0.94;
  const v1 = y + 0.82;
  pen.box(u0, v0, u1, v1, 0, 6, stone);
  pen.box(u0, v0, u1, v1, 6, 12, brick);
  pen.windows(u0, v0, u1, v1, 18, (side, t, n, k) => {
    if (t <= 1 || t >= n - 1 || k < 7 || k > 15) return null;
    if (t % 4 === 0) return mix(brick, 0.75);
    return side === "L" ? CREAM : hex("#e4d4c0");
  });
  shakeRoof(pen, u0 - 0.04, v0 - 0.04, u1 + 0.04, v1 + 0.04, 18, 10);
  pen.box(x + 0.1, y + 0.78, x + 0.9, y + 0.98, 8, 3, WOOD_DARK);
  const [cx, cy] = project(x + 0.5, y + 0.55, 16);
  pen.disc(cx, cy, 4, CREAM);
  pen.put(cx, cy - 1, NAVY);
  pen.put(cx + 2, cy, NAVY);
}

// A white dome on a basalt base. Mars Hill is the dark mound. The dome
// stays the plain plaster color so it is still white after the picture
// is fit onto a phone. It is not the capitol dome, and it is not gold.
function drawLowell(pen, l, ambient) {
  const x = l.x;
  const y = l.y;
  const hill = mul(BASALT, ambient);
  pen.box(x + 0.12, y + 0.28, x + 0.88, y + 0.9, 0, 8, hill);
  pen.box(x + 0.28, y + 0.4, x + 0.72, y + 0.78, 8, 10, mul(BASALT_LIT, ambient));
  const [cx, cy] = project(x + 0.5, y + 0.58, 18);
  pen.dome(cx, cy, 16, hex("#f7f4ee"));
  pen.dome(cx, cy - 4, 10, hex("#fffaf2"));
  pen.fillRect(cx - 1, cy - 8, 2, 8, hex("#c8c4bc"));
}

// 1904 Arts and Crafts. Volcanic stone on the ground floor, log courses
// above it, and a shake roof with deep eaves. The horizontal bands are
// the logs. A metal shard here would be the Denver museum.
function drawRiordan(pen, l, ambient) {
  const x = l.x;
  const y = l.y;
  const stone = mul(BASALT_LIT, ambient);
  const u0 = x + 0.08;
  const v0 = y + 0.22;
  const u1 = x + 0.92;
  const v1 = y + 0.84;
  pen.box(u0, v0, u1, v1, 0, 8, stone);
  pen.box(u0 + 0.02, v0 + 0.02, u1 - 0.02, v1 - 0.02, 8, 12, mul(LOG, ambient));
  pen.windows(u0, v0, u1, v1, 20, (side, t, n, k) => {
    if (t <= 1 || t >= n - 2) return null;
    if (k < 8) return k % 3 === 0 ? BASALT : null;
    if (k % 3 === 0) return side === "R" ? WOOD_DARK : LOG;
    if (t > n * 0.35 && t < n * 0.6 && k > 10 && k < 16) return CREAM;
    return null;
  });
  shakeRoof(pen, u0 - 0.1, v0 - 0.06, u1 + 0.1, v1 + 0.08, 20, 12);
  pen.box(x + 0.3, y + 0.78, x + 0.7, y + 0.96, 0, 6, WOOD);
}

// A 1920s brick hotel and a tall blank blade. The blade is the silhouette
// that separates this hotel from the Weatherford. It has no letters. A
// word on it would be a sign we are not allowed to copy.
function drawMonteVista(pen, l, ambient, night) {
  const x = l.x;
  const y = l.y;
  const brick = mul(SANDSTONE, ambient);
  const u0 = x + 0.14;
  const v0 = y + 0.22;
  const u1 = x + 0.86;
  const v1 = y + 0.84;
  pen.box(u0, v0, u1, v1, 0, 22, brick);
  pen.windows(u0, v0, u1, v1, 22, (side, t, n, k) => {
    if (t <= 1 || t >= n - 2 || k < 2 || k > 19) return null;
    if (k % STORY === 0) return SANDSTONE_DEEP;
    if (lamp(t, k, 5, 0.35, night)) return LIT;
    return side === "L" ? WINDOW : mix(WINDOW, 0.8);
  });
  pen.box(u0, v0, u1, v1, 22, 3, SANDSTONE_DEEP);
  const [sx, sy] = project(x + 0.72, y + 0.4, 25);
  const blade = night ? hex("#ffc45a") : NEON;
  pen.fillRect(sx - 2, sy - 38, 5, 42, blade);
  pen.fillRect(sx - 4, sy - 38, 9, 3, night ? hex("#ffe0a0") : NEON);
  pen.fillRect(sx - 3, sy - 20, 7, 2, NEON_DIM);
  pen.fillRect(sx - 1, sy - 40, 3, 2, CREAM);
}

// A brick plaza and a plain arch. The arch is the nod to a long race
// finishing on this square. It does not carry a name, a number, or a
// banner. Those would be the race's marks.
function drawHeritage(pen, l) {
  const x = l.x;
  const y = l.y;
  pen.diamond(x, y, SANDSTONE_DEEP);
  pen.insetDiamond(x, y, 0.14, hex("#d7c4a4"));
  const [lx, ly] = project(x + 0.32, y + 0.58, 0);
  const [rx, ry] = project(x + 0.7, y + 0.66, 0);
  for (let i = 0; i < 28; i += 1) {
    pen.fillRect(lx - 2, ly - i, 4, 1, SANDSTONE);
    pen.fillRect(rx - 2, ry - i, 4, 1, SANDSTONE);
  }
  const top = Math.min(ly, ry) - 28;
  const cx = Math.round((lx + rx) / 2);
  const radius = Math.abs(rx - lx) / 2 + 6;
  for (let dx = -radius; dx <= radius; dx += 1) {
    const dy = Math.round(Math.sqrt(Math.max(0, radius * radius - dx * dx)) * 0.45);
    pen.put(cx + dx, top - dy, SANDSTONE);
    pen.put(cx + dx, top - dy + 1, SANDSTONE_DEEP);
  }
}

function bowl(pen, cx, cy, rx, ry, rings, wall, lid) {
  for (let k = 0; k < rings; k += 1) {
    const inset = k * 1.2;
    pen.fillPoly(
      [
        [cx - rx + inset, cy - k],
        [cx, cy - ry - k],
        [cx + rx - inset, cy - k],
        [cx, cy + ry * 0.7 - k],
      ],
      k > rings - 4 ? lid : k % 5 === 0 ? mix(wall, 1.12) : wall,
    );
  }
}

// A wooden dome on a timber drum. The wood is the difference from Lowell's
// white dome. Nothing on the drum is a letter or a mascot.
function drawSkydome(pen, l) {
  const x = l.x;
  const y = l.y;
  const [cx, cy] = project(x + 0.5, y + 0.55);
  bowl(pen, cx, cy, 38, 15, 12, WOOD_DARK, WOOD);
  pen.dome(cx, cy - 8, 22, hex("#c4a06a"));
  pen.dome(cx, cy - 12, 14, hex("#a07848"));
  pen.fillRect(cx - 10, cy + 2, 20, 3, SHAKE_DARK);
}

function drawLandmark(pen, l, ambient, night) {
  if (l.key === "unionStation") drawDepot(pen, l, ambient);
  else if (l.key === "courthouse") drawLowell(pen, l, ambient);
  else if (l.key === "artMuseum") drawRiordan(pen, l, ambient);
  else if (l.key === "heritageSquare") drawHeritage(pen, l);
  else if (l.key === "walkupSkydome") drawSkydome(pen, l);
  else if (l.key === "cathedral") drawMonteVista(pen, l, ambient, night);
}

function drawPark(pen, p) {
  const x = p.x;
  const y = p.y;
  // Buffalo Park is the dry mesa. Thorpe is the darker lawn. Wheeler and
  // the numbered neighborhood parks share the middle green. None of them
  // gets a pond. A pond is the water this city does not have.
  const mesa = p.name === "Cheesman Park";
  const thorpe = p.name === "Washington Park";
  const lawn = mesa ? MESA : thorpe ? hex("#2f5a32") : LAWN;
  if (mesa) {
    pen.diamond(x, y, PATH);
    pen.insetDiamond(x, y, 0.16, MESA);
    pen.insetDiamond(x, y, 0.28, MESA_LIT);
  } else {
    pen.diamond(x, y, lawn);
    pen.insetDiamond(x, y, 0.1, thorpe ? hex("#3e7a44") : LAWN_LIT);
  }
  if (thorpe) {
    const [ax, ay] = project(x + 0.35, y + 0.4, 0);
    const [bx, by] = project(x + 0.62, y + 0.48, 0);
    for (let i = 0; i < 12; i += 1) {
      pen.put(ax, ay - i, WOOD_DARK);
      pen.put(bx, by - i, WOOD_DARK);
    }
    pen.hline(ax, bx, Math.min(ay, by) - 12, WOOD);
  }
  if (p.name === "City Park") {
    pen.box(x + 0.38, y + 0.4, x + 0.68, y + 0.7, 0, 8, CREAM);
    shakeRoof(pen, x + 0.32, y + 0.34, x + 0.74, y + 0.76, 8, 7);
  }
  const spots = [
    [0.16, 0.2, true],
    [0.82, 0.18, true],
    [0.14, 0.8, true],
    [0.84, 0.82, true],
  ];
  for (const [u, v, big] of spots) {
    const [tx, ty] = project(x + u, y + v);
    ponderosa(pen, tx, ty, big);
  }
}

function drawQuest(pen, q, ambient) {
  const x = q.x;
  const y = q.y;
  const name = q.name;
  if (name === "Coors Field") {
    pen.diamond(x, y, LAWN);
    pen.diamond(x + 1, y, LAWN_LIT);
    pen.box(x + 0.2, y + 0.35, x + 1.7, y + 0.7, 0, 8, WOOD);
    shakeRoof(pen, x + 0.15, y + 0.3, x + 1.75, y + 0.75, 8, 6);
    return;
  }
  if (name === "Ball Arena") {
    pen.diamond(x, y, DIRT);
    pen.diamond(x + 1, y + 1, DIRT);
    const [ax, ay] = project(x + 0.2, y + 0.8);
    const [bx, by] = project(x + 1.8, y + 1.1);
    pen.hline(ax, bx, Math.round((ay + by) / 2), PATH);
    ponderosa(pen, ax, ay - 4, true);
    ponderosa(pen, bx, by - 4, false);
    return;
  }
  if (name === "Empower Field at Mile High") {
    pen.diamond(x, y, hex("#6a8a40"));
    const [tx, ty] = project(x + 1, y + 1, 0);
    for (let i = 0; i < 22; i += 1) pen.put(tx, ty - i, WOOD);
    pen.fillRect(tx - 4, ty - 24, 9, 4, SHAKE);
    return;
  }
  if (name === "Red Rocks Amphitheatre") {
    const bands = ["#c45c3a", "#8e3e28", "#d08a58", "#6a4034", "#a85840"];
    for (let i = 0; i < bands.length; i += 1) {
      pen.box(x + 0.08, y + 0.15 + i * 0.16, x + 1.9, y + 0.32 + i * 0.16, 0, 4, hex(bands[i]));
    }
    return;
  }
  if (name === "Big Blue Bear") {
    const wall = mul(SANDSTONE, ambient);
    pen.box(x + 0.15, y + 0.2, x + 1.15, y + 1.1, 0, 28, wall);
    pen.box(x + 0.85, y + 0.45, x + 1.8, y + 1.35, 0, 20, mix(wall, 0.92));
    pen.box(x + 0.15, y + 0.2, x + 1.15, y + 1.1, 28, 3, CREAM);
    return;
  }
  if (name === "Confluence Park bridge") {
    for (let i = 0; i < 4; i += 1) {
      pen.box(x + 0.08 + i * 0.46, y + 0.25, x + 0.48 + i * 0.46, y + 0.9, 0, 16, i % 2 ? SANDSTONE : hex("#d0c2b0"));
      const [nx, ny] = project(x + 0.28 + i * 0.46, y + 0.7, 12);
      pen.fillRect(nx - 6, ny, 12, 2, NEON);
    }
    return;
  }
  if (name === "16th Street Mall") {
    for (let i = 0; i < 3; i += 1) {
      const wall = mul(i % 2 ? SANDSTONE : hex("#d7c4a4"), ambient);
      pen.box(x + 0.1 + i * 0.6, y + 0.2, x + 0.64 + i * 0.6, y + 0.9, 0, 18, wall);
    }
    const [px, py] = project(x + 0.2, y + 1.3, 0);
    pen.hline(px, px + 64, py, PATH);
    return;
  }
  if (name === "Cherry Creek Trail") {
    pen.diamond(x, y, hex("#6a8a40"));
    pen.diamond(x + 1, y, DIRT);
    pen.diamond(x, y + 1, hex("#3f6a3a"));
    pen.diamond(x + 1, y + 1, DIRT);
    const [ax, ay] = project(x + 0.15, y + 1.6);
    const [bx, by] = project(x + 1.8, y + 0.3);
    pen.hline(ax, bx, ay, PATH);
    pen.hline(ax, bx, ay + 1, hex("#b08960"));
    ponderosa(pen, ax + 8, ay - 6, true);
    ponderosa(pen, bx - 10, by - 6, false);
    return;
  }
  if (name === "Denver Zoo") {
    pen.diamond(x, y, LAWN);
    pen.diamond(x + 1, y + 1, LAWN_LIT);
    pen.box(x + 0.25, y + 0.3, x + 1.7, y + 1.15, 0, 14, mul(BASALT_LIT, ambient));
    shakeRoof(pen, x + 0.15, y + 0.2, x + 1.85, y + 1.25, 14, 10);
    return;
  }
  if (name === "Denver Botanic Gardens") {
    pen.diamond(x, y, LAWN);
    pen.diamond(x + 1, y, LAWN_LIT);
    pen.diamond(x, y + 1, hex("#6a8a40"));
    pen.diamond(x + 1, y + 1, MESA);
    const beds = [
      [0.35, 0.4, SANDSTONE],
      [0.9, 0.45, CREAM],
      [0.5, 1.1, PINE_LIT],
      [1.15, 1.05, hex("#d08a58")],
    ];
    for (const [u, v, color] of beds) pen.box(x + u, y + v, x + u + 0.35, y + v + 0.28, 0, 3, color);
    ponderosa(pen, project(x + 1.5, y + 0.4)[0], project(x + 1.5, y + 0.4)[1], true);
    return;
  }
  if (name === "Denver Athletic Club") {
    const wall = mul(SANDSTONE, ambient);
    pen.box(x + 0.2, y + 0.25, x + 1.7, y + 1.2, 0, 24, wall);
    pen.box(x + 0.35, y + 0.4, x + 1.55, y + 1.35, 16, 3, NEON);
    pen.box(x + 0.55, y + 0.5, x + 1.3, y + 0.95, 24, 8, WOOD_DARK);
    return;
  }
  pen.box(x + 0.2, y + 0.2, x + 1.6, y + 1.6, 0, 12, mul(BASALT_LIT, ambient));
  shakeRoof(pen, x + 0.15, y + 0.15, x + 1.7, y + 1.7, 12, 8);
}

export const flagstaffTheme = {
  id: "Flagstaff",
  labels: FLAGSTAFF_LABELS,
  ground: GROUND,
  mountains: MOUNTAINS,
  // No lake field. The lip under the diamond is dust and pine duff, not a bay.
  // drawHorizon replaces the ridge so the horizon is the peaks.
  sky: {
    day: ["#1a2c4a", "#243656", "#2a3a52"],
    night: ["#0c1422", "#121a2e", "#1a2436"],
    cloud: "#3a4a62",
  },
  grass: ["#3f6a3a", "#1e3d28", "#6a8a40"],
  road: { day: "#3a3634", night: "#241e1c" },
  sidewalk: { day: "#c4b09a", night: "#6a5a4c" },
  curb: { day: "#8a7060", night: "#3a322c" },
  lane: { day: "#e6d2b0", night: "#f4a030" },
  crosswalk: "#f3ead8",
  skirt: ["#b89a78", "#5a4638"],
  drawHorizon: drawSkyline,
  // Continues the pines and the meadow into the columns past the 1280
  // picture. A wide window used to repeat one edge pixel there, and the
  // tree line stopped. The peaks stay on their columns.
  extendHorizon,
  drawBuilding,
  drawLandmark,
  drawPark,
  drawQuest,
};
