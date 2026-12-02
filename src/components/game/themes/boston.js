// Boston's colors and silhouettes.
//
// The mile rules are still the ones in rules.js. This file only changes
// what a slot looks like, and what we call it. A 100-mile landmark is
// still the unionStation slot. Here that slot is the Paul Revere House,
// not Union Station. The save stores the slot key. The labels map below
// is the Boston name for that key, so a tap popup can read the real name
// without a second table.
//
// The palette is a New England fall: navy, ivory, fired brick, forest
// green, and one wine accent. Nothing in this file draws a wordmark, a
// team mark, a race banner, or a gold dome. Denver already has the gold
// dome. The Old State House is a brick block with a white cupola. The
// finish line on Boylston Street is plain stripes and a bare gantry.
// Fenway is a green wall, light towers, and a blank scoreboard.
//
// What should still be obvious when the whole city fits on a phone:
//   two-story houses are clapboard with a steep gable and a center
//   chimney, four-story rows are brick with black shutters and a stoop,
//   the mid-rises are granite and brick with stone lintels, the tall
//   blocks wear a cupola, and the distance is steeples and fall trees
//   rather than a glass skyline or a snowy range.

import { labelsFor } from "../../../lib/landmarkNames.js";
import { hex, mix, mul, pick, rng } from "../pixelPen";
import { STORY, project } from "../sceneLayout";
import { drawSkyline, extendHorizon, RIVER_DEPTH } from "./bostonSkyline";

const NAVY = hex("#252C45");
const IVORY = hex("#EFEAD7");
const BRICK = hex("#9A504D");
const BRICK_DARK = hex("#6E3836");
const FOREST = hex("#374F2F");
const WINE = hex("#652631");
const WOOD = hex("#8B5A32");
const WOOD_DARK = hex("#5C3A22");
const GRANITE = hex("#C8C2B4");
const GRANITE_DARK = hex("#8E8880");
const WINDOW = hex("#1A2030");
const LIT = hex("#FFD0A0");
const GLOW = hex("#FFC878");
const GLOW_DIM = hex("#E7C48A");
const LEAF = hex("#C4563A");
const GOLD_LEAF = hex("#D4A24A");
const LAWN = hex("#4E6A38");
const LAWN_LIT = hex("#6A8A48");
const WATER = hex("#3E6E8C");
const PATH = hex("#C4B89A");

const GROUND = {
  // The far color is what the strip used to be: dark green under the
  // steeples. keepFar leaves those rows to the river painter. Changing
  // this hex does not move the Charles. RIVER_DEPTH is the same number
  // the skyline paints, so a green line cannot open under the bank.
  far: "#3A4634",
  mid: "#6A5344",
  // Warm dust under the lots. A blue near color would read as the Charles
  // coming back under the diamond. The river is only the far strip, in
  // the pinned skyline, where a turn cannot drag it.
  near: "#C4A882",
  farUntil: RIVER_DEPTH,
  midUntil: 72,
  keepFar: true,
};

const MOUNTAINS = {
  // Unused by the skyline painter. Kept so a caller that only reads colors
  // still finds a mountain object. drawHorizon paints the steeples instead
  // of the seven-peak ridge these numbers would have made.
  rock: "#6E3836",
  rockShade: "#252C45",
  snow: "#EFEAD7",
  snowShade: "#C8C2B4",
  foothill: "#374F2F",
  foothillShade: "#2A3C24",
  snowline: 400,
  main: { seed: 4, hmin: 8, hmax: 24 },
  foothills: { seed: 8, hmin: 4, hmax: 12 },
};

// Names a person would say, keyed by the slot the simulator already uses.
// Drawing code matches the slot (or the Denver quest name). The landmark
// names come from landmarkNames.js, which is also what the tap card
// reads, so the two cannot drift. Parks and side quests do not open a
// card. They stay in this map only.
export const BOSTON_LABELS = {
  ...labelsFor("Boston"),
  "Cherry Creek Trail": "Freedom Trail",
  "Denver Zoo": "Arnold Arboretum",
  "Denver Botanic Gardens": "Castle Island",
  "Big Blue Bear": "Custom House Tower",
  "Denver Athletic Club": "Trinity Church",
  "Cheesman Park": "Boston Common",
  "Washington Park": "Public Garden",
  "City Park": "Charles River Esplanade",
  "Coors Field": "Minuteman Bikeway",
  "Ball Arena": "Harvard Bridge",
  "Empower Field at Mile High": "Emerald Necklace",
  "Confluence Park bridge": "Newbury Street",
  "16th Street Mall": "Beacon Street",
  "Red Rocks Amphitheatre": "Commonwealth Avenue",
};

function lamp(t, k, variant, chance, night) {
  if (!night || chance <= 0) return false;
  const n = Math.abs((t * 17 + k * 13 + (variant | 0) * 9) % 100);
  return n < chance * 100;
}

function builtHeight(b, minStories) {
  const stories = b.status === "complete" ? b.targetStories : Math.max(0.35, b.storiesBuilt);
  return Math.max(STORY * minStories, Math.round(stories * STORY));
}

// A maple, not a pine and not a round green bush. The crown mixes fired
// brick, gold, and forest so a row of them reads as fall when the city is
// fit on a phone. A filled dark-green ball disappeared at that size and
// left a brown trunk. `big` is a park tree. The yard tree is narrower, so
// the house still owns the lot.
function maple(pen, x, y, big) {
  const trunk = hex("#5A3828");
  const trunkH = big ? 14 : 10;
  for (let i = 0; i < trunkH; i += 1) pen.put(x, y - i, trunk);
  const crown = big ? 10 : 6;
  const leaves = [LEAF, GOLD_LEAF, FOREST, hex("#E08A3C")];
  for (let dy = 0; dy <= crown; dy += 1) {
    const w = Math.max(1, Math.round(crown * Math.sin((dy / crown) * Math.PI) * 0.9));
    for (let dx = -w; dx <= w; dx += 1) {
      if ((dx + dy) % 4 === 0) continue;
      pen.put(x + dx, y - trunkH - dy + 2, leaves[Math.abs(dx * 3 + dy) % leaves.length]);
    }
  }
}

function gableRoof(pen, u0, v0, u1, v1, z, rh) {
  pen.gable(u0, v0, u1, v1, z, rh, WOOD);
  const [cx, cy] = project((u0 + u1) / 2, (v0 + v1) / 2, z + rh);
  pen.fillRect(cx - 2, cy - 1, 5, 2, WOOD_DARK);
}

// The chimney is drawn in screen pixels after the roof. A box at the ridge
// gets buried in the gable, and a colonial house without a chimney is just
// a shed.
function chimney(pen, u, v, z) {
  const [cx, cy] = project(u, v, z);
  pen.fillRect(cx - 2, cy - 12, 5, 14, BRICK);
  pen.fillRect(cx - 3, cy - 14, 7, 3, BRICK_DARK);
}

function cupola(pen, u, v, z) {
  const [cx, cy] = project(u, v, z);
  pen.fillRect(cx - 5, cy - 6, 11, 7, IVORY);
  pen.dome(cx, cy - 6, 7, IVORY);
  // A dark finial, not a gold one. Gold on a cupola is the capitol Denver
  // already draws, and this city does not get a second one.
  pen.fillRect(cx - 1, cy - 16, 2, 5, NAVY);
}

function gasLamp(pen, u, v, night) {
  const [x, y] = project(u, v, 0);
  for (let i = 0; i < 16; i += 1) pen.put(x, y - i, NAVY);
  const glow = night ? GLOW : GLOW_DIM;
  pen.fillRect(x - 2, y - 20, 5, 4, glow);
  pen.put(x, y - 21, night ? hex("#FFE0B0") : glow);
}

function cobbles(pen, x, y) {
  const [ax, ay] = project(x + 0.08, y + 0.9);
  const [bx, by] = project(x + 0.92, y + 0.98);
  const steps = Math.max(8, Math.abs(bx - ax));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const px = Math.round(ax + (bx - ax) * t);
    const py = Math.round(ay + (by - ay) * t);
    const a = i % 2 ? hex("#6A6058") : hex("#B1A494");
    const b = i % 2 ? hex("#B1A494") : hex("#6A6058");
    pen.put(px, py, a);
    pen.put(px, py + 1, b);
  }
}

function fanlight(pen, u, v, z) {
  const [x, y] = project(u, v, z);
  pen.dome(x, y, 5, IVORY);
  pen.put(x, y - 3, NAVY);
  pen.put(x - 2, y - 1, NAVY);
  pen.put(x + 2, y - 1, NAVY);
  pen.fillRect(x - 2, y, 5, 8, NAVY);
}

function smallPanes(side, t, k, night, variant, wall) {
  if (k % 3 === 0) return mix(wall, side === "L" ? 0.78 : 0.62);
  const col = t % 4;
  if (col === 0) return mix(wall, 0.9);
  if (col === 2) return IVORY;
  if (lamp(t, k, variant, 0.35, night)) return LIT;
  return side === "L" ? WINDOW : mix(WINDOW, 0.85);
}

// Two or three runs. Painted clapboard, a steep wood gable, one chimney
// on the ridge, and small panes. A flat roof here would be a rowhouse
// from another city. A glass wall would be a tower this city does not have.
function drawColonial(pen, b, ambient, night) {
  const rand = rng(b.variant || b.id * 97 || 1);
  const h = builtHeight(b, 1);
  const wall = mul(hex(pick(rand, ["#EFEAD7", "#E4D8C4", "#CDB892"])), ambient);
  const u0 = b.x + 0.18;
  const v0 = b.y + 0.2;
  const u1 = b.x + 0.82;
  const v1 = b.y + 0.78;
  pen.box(u0, v0, u1, v1, 0, h, wall);
  pen.windows(u0, v0, u1, v1, h, (side, t, n, k) => {
    if (k >= h - 1 || t <= 1 || t >= n - 2) return null;
    return smallPanes(side, t, k, night, b.variant, wall);
  });
  const roofH = Math.max(26, Math.round(h + 12));
  gableRoof(pen, u0 - 0.1, v0 - 0.06, u1 + 0.1, v1 + 0.06, h, roofH);
  chimney(pen, (u0 + u1) / 2, (v0 + v1) / 2, h + roofH);
  const [tx, ty] = project(b.x + 0.12, b.y + 0.88);
  maple(pen, tx, ty, false);
}

function shuttered(side, t, k, night, variant, wall) {
  if (k % STORY === 0) return GRANITE;
  const col = t % 6;
  if (col === 0 || col === 5) return NAVY;
  if (col === 2 || col === 3) return mix(wall, side === "L" ? 0.92 : 0.7);
  if (lamp(t, k, variant, 0.3, night)) return LIT;
  return side === "L" ? WINDOW : mix(WINDOW, 0.85);
}

// Four to six runs. Beacon Hill brick: black shutters, a granite stoop,
// a fanlight over the door, a gas lamp, and cobbles at the curb. The roof
// is a low cornice, not the steep gable the small houses wear.
function drawFederal(pen, b, ambient, night) {
  const h = builtHeight(b, 2);
  const wall = mul(BRICK, ambient);
  const u0 = b.x + 0.1;
  const v0 = b.y + 0.14;
  const u1 = b.x + 0.9;
  const v1 = b.y + 0.76;
  pen.box(u0, v0, u1, v1, 0, h, wall);
  pen.windows(u0, v0, u1, v1, h, (side, t, n, k) => {
    if (t <= 1 || t >= n - 2 || k >= h - 1 || k < 2) return null;
    return shuttered(side, t, k, night, b.variant, wall);
  });
  pen.box(u0, v0, u1, v1, h, 3, GRANITE);
  pen.box(b.x + 0.38, v1 - 0.02, b.x + 0.62, b.y + 0.96, 0, 5, GRANITE);
  if (h > 12) {
    fanlight(pen, b.x + 0.5, b.y + 0.74, 8);
    gasLamp(pen, b.x + 0.78, b.y + 0.9, night);
  }
  cobbles(pen, b.x, b.y);
}

// A sash, not a curtain wall. Four bands of framed openings, with a brick
// pier between them and a granite lintel. A muntin on every pixel turned
// the wall into a grid of dots, which is what read as glass.
function sashWindow(side, t, k, night, variant) {
  const band = Math.floor(k / 12);
  const row = k % 12;
  if (band > 3 || row < 3 || row > 8) return null;
  const col = t % 12;
  if (col < 3 || col > 8) return null;
  if (row === 3 || row === 8 || col === 3 || col === 8) return row === 3 ? GRANITE : IVORY;
  if (lamp(t, k, variant, 0.35, night)) return LIT;
  return side === "L" ? WINDOW : mix(WINDOW, 0.85);
}

// Eight to twelve runs. Taller than a Beacon Hill row, and still a block:
// the story count is not drawn as twelve stacked slits. A shaft of those
// slits is the modern tower this tier was turning into.
function blockHeight(b) {
  const stories = b.status === "complete" ? b.targetStories : Math.max(0.35, b.storiesBuilt);
  const clamped = Math.max(8, Math.min(12, stories));
  return Math.round(44 + ((clamped - 8) / 4) * 14);
}

function drawCommercial(pen, b, ambient, night) {
  const h = blockHeight(b);
  const granite = Math.abs(b.variant | 0) % 2 === 0;
  const wall = mul(granite ? GRANITE : BRICK, ambient);
  const u0 = b.x + 0.06;
  const v0 = b.y + 0.1;
  const u1 = b.x + 0.94;
  const v1 = b.y + 0.9;
  pen.box(u0, v0, u1, v1, 0, h, wall);
  pen.windows(u0, v0, u1, v1, h, (side, t, n, k) => {
    if (t <= 1 || t >= n - 2 || k < 2 || k >= h - 1) return null;
    return sashWindow(side, t, k, night, b.variant);
  });
  pen.box(u0 - 0.02, v0 - 0.02, u1 + 0.02, v1 + 0.02, h, 4, GRANITE);
  chimney(pen, b.x + 0.28, b.y + 0.4, h + 4);
  chimney(pen, b.x + 0.72, b.y + 0.62, h + 4);
}

// The mile count is still 20 to 30 stories. Drawn at that height the block
// is a glass tower and it covers the river. The hall stays low and wide.
// The cupola is the top, not another twenty floors.
function hallHeight(b) {
  const stories = b.status === "complete" ? b.targetStories : Math.max(0.35, b.storiesBuilt);
  const clamped = Math.max(20, Math.min(30, stories));
  return Math.round(32 + ((clamped - 20) / 10) * 12);
}

function drawHall(pen, b, ambient, night, wall, trim) {
  const h = hallHeight(b);
  const u0 = b.x + 0.04;
  const v0 = b.y + 0.08;
  const u1 = b.x + 0.96;
  const v1 = b.y + 0.92;
  pen.box(u0, v0, u1, v1, 0, 6, mul(trim, ambient));
  pen.box(u0, v0, u1, v1, 6, h - 6, wall);
  pen.windows(u0, v0, u1, v1, h, (side, t, n, k) => {
    if (t <= 1 || t >= n - 2 || k < 6 || k >= h - 2) return null;
    return sashWindow(side, t, k, night, b.variant);
  });
  pen.box(u0 - 0.02, v0, u1 + 0.02, v1, h, 4, IVORY);
  cupola(pen, b.x + 0.5, b.y + 0.5, h + 4);
}

// Twenty to thirty runs. A wide brick or granite civic hall with ivory
// trim, small panes, and a cupola. Three wall mixes, from the variant, so
// a square is not one hall copied. None of them steps back into a tower,
// and none of them is a gold dome.
function drawCivic(pen, b, ambient, night) {
  const kind = Math.abs(b.variant | 0) % 3;
  if (kind === 0) drawHall(pen, b, ambient, night, mul(BRICK, ambient), GRANITE);
  else if (kind === 1) drawHall(pen, b, ambient, night, mul(GRANITE, ambient), BRICK);
  else drawHall(pen, b, ambient, night, mul(mix(BRICK, 0.92), ambient), IVORY);
}

// A brick civic block. The banner is ivory cloth with one wine bar. A
// seal or a word on that cloth would be a mark.
function drawState(pen, b, ambient, night) {
  const h = blockHeight(b);
  const wall = mul(BRICK, ambient);
  const u0 = b.x + 0.1;
  const v0 = b.y + 0.12;
  const u1 = b.x + 0.9;
  const v1 = b.y + 0.9;
  pen.box(u0, v0, u1, v1, 0, h, wall);
  pen.windows(u0, v0, u1, v1, h, (side, t, n, k) => {
    if (t <= 1 || t >= n - 2 || k < 2 || k >= h - 2) return null;
    return sashWindow(side, t, k, night, b.variant);
  });
  pen.box(u0, v0, u1, v1, h, 3, GRANITE_DARK);
  const [cx, cy] = project(b.x + 0.62, b.y + 0.3, h + 3);
  for (let i = 0; i < 12; i += 1) pen.put(cx, cy - i, IVORY);
  for (let i = 0; i < 8; i += 1) {
    pen.put(cx + 1 + i, cy - 12, IVORY);
    pen.put(cx + 1 + i, cy - 11, i > 1 && i < 6 ? WINE : IVORY);
    pen.put(cx + 1 + i, cy - 10, IVORY);
  }
}

function drawMuseum(pen, b, ambient) {
  const h = Math.min(blockHeight(b) + 8, 64);
  const wall = mul(BRICK, ambient);
  const u0 = b.x + 0.1;
  const v0 = b.y + 0.16;
  const u1 = b.x + 0.9;
  const v1 = b.y + 0.86;
  pen.box(u0, v0, u1, v1, 0, 8, mul(GRANITE, ambient));
  pen.box(u0, v0, u1, v1, 8, h - 8, wall);
  pen.windows(u0, v0, u1, v1, h, (side, t, n, k) => {
    if (t <= 1 || t >= n - 2 || k < 8 || k >= h - 2) return null;
    return sashWindow(side, t, k, false, 2);
  });
  gableRoof(pen, u0 - 0.04, v0 - 0.02, u1 + 0.04, v1 + 0.02, h, 12);
}

// The capitol slot. It is a building, so a quarter turn mirrors it with
// the houses. The balcony runs the full front and the cupola sits on the
// center, so the flipped drawing is still the Old State House. It is a
// white cupola on brick, not the gold dome on Denver's capitol and not
// the gold dome on the Massachusetts State House.
function drawOldStateHouse(pen, b, ambient, night) {
  // The slot still grows with the 13.1 miles. Drawn at that full height,
  // with a window in every pixel, it was a glass shaft. The brick block
  // stays a block, and the white cupola is the top.
  const h = Math.max(40, Math.min(56, builtHeight(b, 2)));
  const brick = mul(BRICK, ambient);
  const u0 = b.x + 0.12;
  const v0 = b.y + 0.16;
  const u1 = b.x + 0.88;
  const v1 = b.y + 0.86;
  pen.box(u0, v0, u1, v1, 0, h, brick);
  pen.windows(u0, v0, u1, v1, h, (side, t, n, k) => {
    if (t <= 1 || t >= n - 2 || k < 4 || k >= h - 2) return null;
    return sashWindow(side, t, k, night, b.variant);
  });
  const balcony = Math.max(10, Math.round(h * 0.38));
  pen.box(u0, v0, u1, v1, balcony, 3, IVORY);
  pen.box(b.x + 0.4, b.y + 0.4, b.x + 0.6, b.y + 0.62, h, 14, IVORY);
  cupola(pen, b.x + 0.5, b.y + 0.51, h + 14);
  const [cx, cy] = project(b.x + 0.5, b.y + 0.51, Math.round(h * 0.62));
  pen.disc(cx, cy, 4, IVORY);
  pen.disc(cx, cy, 2, NAVY);
}

function drawBuilding(pen, b, ambient, night) {
  if (b.type === "capitol") {
    drawOldStateHouse(pen, b, ambient, night);
    return;
  }
  if (b.type === "rowhouse") {
    drawColonial(pen, b, ambient, night);
    return;
  }
  if (b.type === "mixeduse") {
    drawFederal(pen, b, ambient, night);
    return;
  }
  if (b.type === "office") {
    drawCommercial(pen, b, ambient, night);
    return;
  }
  if (b.type === "skyscraper") {
    drawCivic(pen, b, ambient, night);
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
  drawCommercial(pen, b, ambient, night);
}

// The 1680 house. The second floor jetties out over the first, the roof
// is a steep gable, and the chimney is in the middle. Small panes, no sign.
function drawRevereHouse(pen, l, ambient, night) {
  const x = l.x;
  const y = l.y;
  const wood = mul(WOOD, ambient);
  const clap = mul(hex("#CDB892"), ambient);
  const u0 = x + 0.22;
  const v0 = y + 0.32;
  const u1 = x + 0.78;
  const v1 = y + 0.78;
  pen.box(u0, v0, u1, v1, 0, 10, wood);
  pen.box(u0 - 0.08, v0 - 0.06, u1 + 0.08, v1 + 0.04, 10, 12, clap);
  pen.windows(u0 - 0.08, v0 - 0.06, u1 + 0.08, v1 + 0.04, 22, (side, t, n, k) => {
    if (t <= 1 || t >= n - 2 || k < 2 || k > 20) return null;
    return smallPanes(side, t, k, night, 4, clap);
  });
  gableRoof(pen, u0 - 0.14, v0 - 0.1, u1 + 0.14, v1 + 0.08, 22, 28);
  chimney(pen, x + 0.5, y + 0.55, 50);
}

function drawHorse(pen, cx, cy) {
  const bronze = hex("#6E4E32");
  const dark = hex("#3E2C1C");
  pen.fillRect(cx - 10, cy - 10, 18, 6, bronze);
  pen.fillRect(cx + 6, cy - 16, 4, 8, bronze);
  pen.fillRect(cx + 8, cy - 18, 6, 4, dark);
  pen.fillRect(cx - 7, cy - 4, 2, 8, dark);
  pen.fillRect(cx - 2, cy - 4, 2, 8, dark);
  pen.fillRect(cx + 4, cy - 4, 2, 8, dark);
  pen.fillRect(cx + 8, cy - 4, 2, 8, dark);
  pen.fillRect(cx + 1, cy - 18, 3, 8, dark);
  pen.put(cx + 2, cy - 20, dark);
}

// The statue in front, the Old North steeple behind it. The two lanterns
// are dark by day and lit after dusk. There is no sentence on the tower.
// A word here would be the signal the story is famous for, and this
// drawing does not letter it.
function drawRevereStatue(pen, l, ambient, night) {
  const x = l.x;
  const y = l.y;
  pen.box(x + 0.36, y + 0.28, x + 0.64, y + 0.68, 0, 14, mul(BRICK, ambient));
  pen.box(x + 0.42, y + 0.36, x + 0.58, y + 0.6, 14, 40, IVORY);
  const [sx, sy] = project(x + 0.5, y + 0.48, 54);
  for (let i = 0; i < 30; i += 1) {
    const w = Math.max(0, 5 - Math.floor(i / 6));
    pen.fillRect(sx - w, sy - i, w * 2 + 1, 1, i % 2 ? IVORY : hex("#D9D0BA"));
  }
  const glow = night ? GLOW : NAVY;
  pen.fillRect(sx - 4, sy + 8, 2, 4, glow);
  pen.fillRect(sx + 2, sy + 8, 2, 4, glow);
  const [hx, hy] = project(x + 0.5, y + 0.82, 0);
  drawHorse(pen, hx, hy);
}

// A long brick hall and a white cupola. The vane is a small arrow. The
// grasshopper that belongs on the real roof is a mark, so it is not drawn.
function drawFaneuil(pen, l, ambient) {
  const x = l.x;
  const y = l.y;
  const brick = mul(BRICK, ambient);
  const u0 = x + 0.06;
  const v0 = y + 0.28;
  const u1 = x + 0.94;
  const v1 = y + 0.82;
  pen.box(u0, v0, u1, v1, 0, 8, mul(GRANITE, ambient));
  pen.box(u0, v0, u1, v1, 8, 16, brick);
  pen.windows(u0, v0, u1, v1, 24, (side, t, n, k) => {
    if (t <= 1 || t >= n - 2 || k < 4 || k > 21) return null;
    if (k < 10 && t % 5 === 2) return IVORY;
    if (k % STORY === 0) return GRANITE;
    if (t % 4 === 0) return mix(brick, 0.8);
    return side === "L" ? WINDOW : mix(WINDOW, 0.85);
  });
  cupola(pen, x + 0.5, y + 0.55, 24);
  const [vx, vy] = project(x + 0.5, y + 0.55, 46);
  pen.put(vx, vy - 4, NAVY);
  pen.put(vx + 1, vy - 4, NAVY);
  pen.put(vx + 2, vy - 5, NAVY);
  pen.put(vx, vy - 3, NAVY);
}

// A brick meeting house and a tall white spire. It repeats, one every
// 200 miles, the way the Monte Vista repeats in Flagstaff. The spire is
// what separates it from Faneuil's cupola and from the Old State House.
function drawOldSouth(pen, l, ambient, night) {
  const x = l.x;
  const y = l.y;
  const brick = mul(BRICK, ambient);
  const u0 = x + 0.12;
  const v0 = y + 0.3;
  const u1 = x + 0.88;
  const v1 = y + 0.84;
  pen.box(u0, v0, u1, v1, 0, 18, brick);
  pen.windows(u0, v0, u1, v1, 18, (side, t, n, k) => {
    if (t <= 1 || t >= n - 2 || k < 2 || k > 15) return null;
    if (k % STORY === 0) return GRANITE;
    if (lamp(t, k, 7, 0.25, night)) return LIT;
    return side === "L" ? WINDOW : mix(WINDOW, 0.85);
  });
  pen.box(x + 0.4, y + 0.4, x + 0.62, y + 0.64, 18, 36, IVORY);
  const [sx, sy] = project(x + 0.51, y + 0.52, 54);
  for (let i = 0; i < 26; i += 1) {
    const w = Math.max(0, 4 - Math.floor(i / 6));
    pen.fillRect(sx - w, sy - i, w * 2 + 1, 1, IVORY);
  }
  const [cx, cy] = project(x + 0.51, y + 0.52, 28);
  pen.disc(cx, cy, 3, NAVY);
  pen.disc(cx, cy, 1, IVORY);
}

// A street and a plain finish line. The stripes and the gantry have no
// word, no number, and no banner. Those would be the race's marks.
function drawBoylston(pen, l) {
  const x = l.x;
  const y = l.y;
  pen.diamond(x, y, hex("#3A3834"));
  pen.insetDiamond(x, y, 0.16, hex("#5C5854"));
  const [ax, ay] = project(x + 0.28, y + 0.58, 0);
  const [bx, by] = project(x + 0.74, y + 0.66, 0);
  const stripes = 7;
  for (let i = 0; i < stripes; i += 1) {
    const t = stripes === 1 ? 0 : i / (stripes - 1);
    const px = Math.round(ax + (bx - ax) * t);
    const py = Math.round(ay + (by - ay) * t);
    pen.fillRect(px - 1, py - 7, 3, 6, i % 2 ? IVORY : hex("#F7F4EC"));
  }
  pen.fillRect(ax - 2, ay - 30, 3, 30, NAVY);
  pen.fillRect(bx - 2, by - 30, 3, 30, NAVY);
  const bar = Math.min(ay, by) - 30;
  pen.hline(Math.min(ax, bx), Math.max(ax, bx), bar, NAVY);
  pen.hline(Math.min(ax, bx), Math.max(ax, bx), bar + 1, IVORY);
  gasLamp(pen, x + 0.16, y + 0.7, false);
  gasLamp(pen, x + 0.84, y + 0.78, false);
}

// The green wall, four light towers, and a scoreboard with nothing on it.
// A word, a number, or a team mark on that board would be the sign this
// theme does not draw. The wall is painted again in flat green because a
// shaded box drops the forest color and the wall reads as brown on a phone.
function drawFenway(pen, l, night) {
  const x = l.x;
  const y = l.y;
  pen.diamond(x, y, hex("#3F6A32"));
  pen.box(x + 0.08, y + 0.18, x + 0.46, y + 0.86, 0, 34, FOREST);
  pen.box(x + 0.4, y + 0.32, x + 0.92, y + 0.9, 0, 14, BRICK);
  const [wx, wy] = project(x + 0.24, y + 0.62, 20);
  pen.fillRect(wx - 14, wy - 16, 30, 22, FOREST);
  pen.fillRect(wx - 10, wy - 12, 22, 14, hex("#1A1E16"));
  const towers = [
    [0.12, 0.2],
    [0.14, 0.82],
    [0.86, 0.28],
    [0.88, 0.84],
  ];
  const bulb = night ? GLOW : IVORY;
  for (const [u, v] of towers) {
    const [tx, ty] = project(x + u, y + v, 0);
    pen.fillRect(tx - 1, ty - 46, 2, 46, NAVY);
    pen.put(tx, ty - 50, bulb);
    pen.put(tx - 2, ty - 48, bulb);
    pen.put(tx + 2, ty - 48, bulb);
  }
}

function drawLandmark(pen, l, ambient, night) {
  if (l.key === "unionStation") drawRevereHouse(pen, l, ambient, night);
  else if (l.key === "courthouse") drawRevereStatue(pen, l, ambient, night);
  else if (l.key === "artMuseum") drawFaneuil(pen, l, ambient);
  else if (l.key === "cathedral") drawOldSouth(pen, l, ambient, night);
  else if (l.key === "boylstonFinish") drawBoylston(pen, l);
  else if (l.key === "fenwayPark") drawFenway(pen, l, night);
}

function drawPark(pen, p) {
  const x = p.x;
  const y = p.y;
  // Boston Common is open lawn. The Public Garden adds the lagoon, inside
  // this lot only. The Esplanade adds a strip of river, again inside the
  // lot. None of them paints water under the city.
  const common = p.name === "Cheesman Park";
  const garden = p.name === "Washington Park";
  pen.diamond(x, y, common ? LAWN_LIT : LAWN);
  pen.insetDiamond(x, y, 0.12, common ? LAWN : LAWN_LIT);
  if (garden) {
    pen.insetDiamond(x, y, 0.28, WATER);
    const [ax, ay] = project(x + 0.32, y + 0.46, 3);
    const [bx, by] = project(x + 0.7, y + 0.54, 3);
    pen.hline(ax, bx, Math.min(ay, by), IVORY);
    pen.fillRect(ax - 1, ay, 2, 7, GRANITE);
    pen.fillRect(bx - 1, by, 2, 7, GRANITE);
    const hull = Math.round((ax + bx) / 2);
    pen.fillRect(hull - 4, Math.min(ay, by) + 5, 8, 3, IVORY);
  }
  if (p.name === "City Park") {
    pen.box(x + 0.06, y + 0.06, x + 0.94, y + 0.36, 0, 2, WATER);
    pen.box(x + 0.18, y + 0.5, x + 0.82, y + 0.62, 0, 1, PATH);
    pen.box(x + 0.38, y + 0.64, x + 0.68, y + 0.88, 0, 8, IVORY);
    const [cx, cy] = project(x + 0.53, y + 0.76, 8);
    pen.dome(cx, cy, 10, IVORY);
  } else {
    const [ax, ay] = project(x + 0.2, y + 0.62, 0);
    const [bx, by] = project(x + 0.8, y + 0.7, 0);
    pen.hline(ax, bx, Math.round((ay + by) / 2), PATH);
  }
  const spots = [
    [0.16, 0.18, true],
    [0.84, 0.16, true],
    [0.14, 0.84, false],
    [0.86, 0.82, true],
  ];
  for (const [u, v, big] of spots) {
    const [tx, ty] = project(x + u, y + v);
    maple(pen, tx, ty, big);
  }
}

function drawQuest(pen, q, ambient) {
  const x = q.x;
  const y = q.y;
  const name = q.name;
  if (name === "Coors Field") {
    pen.diamond(x, y, LAWN);
    pen.diamond(x + 1, y, PATH);
    const [ax, ay] = project(x + 0.2, y + 0.7);
    const [bx, by] = project(x + 1.7, y + 0.4);
    pen.hline(ax, bx, ay, hex("#8A7048"));
    maple(pen, ax, ay - 4, true);
    maple(pen, bx, by - 4, false);
    return;
  }
  if (name === "Ball Arena") {
    pen.diamond(x, y, WATER);
    pen.diamond(x + 1, y + 1, WATER);
    pen.box(x + 0.15, y + 0.45, x + 1.85, y + 0.7, 6, 3, GRANITE);
    pen.box(x + 0.3, y + 0.4, x + 0.42, y + 0.85, 0, 10, GRANITE_DARK);
    pen.box(x + 1.5, y + 0.55, x + 1.64, y + 1.05, 0, 10, GRANITE_DARK);
    return;
  }
  if (name === "Empower Field at Mile High") {
    pen.diamond(x, y, LAWN);
    pen.diamond(x + 1, y, LAWN_LIT);
    pen.diamond(x, y + 1, FOREST);
    const [ax, ay] = project(x + 0.2, y + 1.4);
    const [bx, by] = project(x + 1.6, y + 0.4);
    pen.hline(ax, bx, ay, PATH);
    maple(pen, ax + 8, ay - 6, true);
    maple(pen, bx - 8, by - 4, true);
    return;
  }
  if (name === "Red Rocks Amphitheatre") {
    pen.diamond(x, y, LAWN);
    pen.diamond(x + 1, y + 1, LAWN_LIT);
    for (let i = 0; i < 4; i += 1) {
      const [tx, ty] = project(x + 0.3 + i * 0.4, y + 0.4 + i * 0.35);
      maple(pen, tx, ty, i % 2 === 0);
    }
    const [ax, ay] = project(x + 0.15, y + 1.5);
    const [bx, by] = project(x + 1.7, y + 0.3);
    pen.hline(ax, bx, Math.round((ay + by) / 2), PATH);
    return;
  }
  if (name === "Big Blue Bear") {
    const wall = mul(GRANITE, ambient);
    pen.box(x + 0.35, y + 0.3, x + 0.85, y + 0.9, 0, 40, wall);
    pen.box(x + 0.42, y + 0.4, x + 0.78, y + 0.8, 40, 10, BRICK);
    const [cx, cy] = project(x + 0.6, y + 0.6, 22);
    pen.disc(cx, cy, 4, IVORY);
    pen.disc(cx, cy, 2, NAVY);
    gableRoof(pen, x + 0.32, y + 0.28, x + 0.88, y + 0.92, 50, 14);
    return;
  }
  if (name === "Confluence Park bridge") {
    for (let i = 0; i < 4; i += 1) {
      const wall = mul(i % 2 ? BRICK : GRANITE, ambient);
      pen.box(x + 0.08 + i * 0.46, y + 0.22, x + 0.46 + i * 0.46, y + 0.85, 0, 16, wall);
      gasLamp(pen, x + 0.18 + i * 0.46, y + 0.9, false);
    }
    return;
  }
  if (name === "16th Street Mall") {
    for (let i = 0; i < 3; i += 1) {
      pen.box(x + 0.1 + i * 0.58, y + 0.22, x + 0.6 + i * 0.58, y + 0.88, 0, 22, mul(BRICK, ambient));
      pen.box(x + 0.1 + i * 0.58, y + 0.22, x + 0.6 + i * 0.58, y + 0.88, 22, 3, GRANITE);
    }
    cobbles(pen, x, y);
    return;
  }
  if (name === "Cherry Creek Trail") {
    pen.diamond(x, y, LAWN);
    pen.diamond(x + 1, y, PATH);
    pen.diamond(x, y + 1, hex("#6A5040"));
    pen.diamond(x + 1, y + 1, LAWN_LIT);
    const [ax, ay] = project(x + 0.15, y + 1.6);
    const [bx, by] = project(x + 1.8, y + 0.3);
    pen.hline(ax, bx, ay, BRICK);
    pen.hline(ax, bx, ay + 1, BRICK_DARK);
    const [sx, sy] = project(x + 1.3, y + 0.45, 0);
    pen.fillRect(sx - 2, sy - 28, 5, 28, IVORY);
    pen.fillRect(sx - 1, sy - 40, 3, 12, IVORY);
    return;
  }
  if (name === "Denver Zoo") {
    pen.diamond(x, y, LAWN);
    pen.diamond(x + 1, y + 1, LAWN_LIT);
    maple(pen, project(x + 0.4, y + 0.5)[0], project(x + 0.4, y + 0.5)[1], true);
    maple(pen, project(x + 1.2, y + 0.4)[0], project(x + 1.2, y + 0.4)[1], true);
    maple(pen, project(x + 0.7, y + 1.2)[0], project(x + 0.7, y + 1.2)[1], false);
    maple(pen, project(x + 1.5, y + 1.1)[0], project(x + 1.5, y + 1.1)[1], true);
    return;
  }
  if (name === "Denver Botanic Gardens") {
    pen.diamond(x, y, LAWN);
    pen.diamond(x + 1, y, WATER);
    pen.box(x + 0.35, y + 0.4, x + 1.15, y + 1.15, 0, 12, GRANITE);
    pen.box(x + 0.5, y + 0.55, x + 1.0, y + 1.0, 12, 8, GRANITE_DARK);
    return;
  }
  if (name === "Denver Athletic Club") {
    const wall = mul(GRANITE, ambient);
    pen.box(x + 0.25, y + 0.3, x + 1.55, y + 1.15, 0, 16, mul(BRICK, ambient));
    pen.box(x + 0.7, y + 0.45, x + 1.15, y + 0.9, 16, 28, wall);
    const [sx, sy] = project(x + 0.92, y + 0.68, 44);
    for (let i = 0; i < 16; i += 1) {
      const w = Math.max(0, 4 - Math.floor(i / 4));
      pen.fillRect(sx - w, sy - i, w * 2 + 1, 1, GRANITE_DARK);
    }
    return;
  }
  pen.box(x + 0.2, y + 0.2, x + 1.6, y + 1.6, 0, 14, mul(BRICK, ambient));
  gableRoof(pen, x + 0.15, y + 0.15, x + 1.7, y + 1.7, 14, 10);
}

export const bostonTheme = {
  id: "Boston",
  labels: BOSTON_LABELS,
  ground: GROUND,
  mountains: MOUNTAINS,
  // No lake field. The lip under the diamond is dust, not the harbor.
  // drawHorizon replaces the ridge so the horizon is the pinned skyline.
  sky: {
    day: ["#7E9EBE", "#C5D0DC", "#E8DCC8"],
    night: ["#252C45", "#1A2034", "#2C2838"],
    cloud: "#E4D8C8",
  },
  grass: ["#374F2F", "#2A3C24", "#6B7A3E"],
  road: { day: "#3A3834", night: "#241E1C" },
  sidewalk: { day: "#C8C2B4", night: "#6A645C" },
  curb: { day: "#8A7068", night: "#3A322C" },
  lane: { day: "#EFEAD7", night: "#C4A06A" },
  crosswalk: "#EFEAD7",
  skirt: ["#B89A78", "#5A4638"],
  drawHorizon: drawSkyline,
  // Continues the same shore tiles into the columns past the 1280 picture.
  // A wide window used to repeat one edge pixel there, and the river stopped.
  extendHorizon,
  drawBuilding,
  drawLandmark,
  drawPark,
  drawQuest,
};
