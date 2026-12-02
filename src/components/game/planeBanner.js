// The sky plane and the quote banner it tows.
//
// The banner used to be an HTML box parked under the flight path. That
// read as a sign hanging in the page, not as cloth behind an airplane.
// Both are drawn here, in screen pixels, on the same pass as the old
// plane. The city texture is not involved, so Denver, Austin, Tokyo,
// Flagstaff, and Boston keep their own buildings. Only the cloth colors change,
// and those colors are the banner colors already chosen for each frame.
//
// The plane always faces the way it is moving. The banner always sits
// on the tail side of that direction, tied on with a rope. The letters
// are drawn left to right either way. Flipping them with the sprite
// would make the quote mirror-writing.

// One cell of the plane drawing. Phone widths use 3 screen pixels per
// cell. A wide window uses 4, because a CSS pixel is smaller there and
// a 2px block that reads on a phone turns into a speck on a desktop.
const PHONE_SCALE = 3;
const DESK_SCALE = 4;

// Cells of rope between the tail and the cloth. Long enough to see,
// short enough that the quote still fits beside the plane on a 390px phone.
const ROPE_CELLS = 10;

// How far the propeller reaches past the nose, including its outline.
// The travel math keeps that tip on screen at mid-flight.
const PROP_REACH = 7;

const GLYPH_W = 3;
const GLYPH_H = 5;
const ADVANCE = GLYPH_W + 1;
const HEM = 1;
const PAD = 1;

// Same 3×5 shapes as the loading-screen font in prototype/loading.js.
// Upper case only: at this size a lowercase bowl turns into a smudge,
// and the rest of the UI is already capital letters.
const FONT = {
  A: "010101111101101",
  B: "110101110101110",
  C: "011100100100011",
  D: "110101101101110",
  E: "111100110100111",
  F: "111100110100100",
  G: "011100101101011",
  H: "101101111101101",
  I: "111010010010111",
  J: "001001001101010",
  K: "101101110101101",
  L: "100100100100111",
  M: "101111111101101",
  N: "110101101101101",
  O: "010101101101010",
  P: "110101110100100",
  Q: "010101101110011",
  R: "110101110101101",
  S: "011100010001110",
  T: "111010010010010",
  U: "101101101101111",
  V: "101101101101010",
  W: "101101111111101",
  X: "101101010101101",
  Y: "101101010010010",
  Z: "111001010100111",
  0: "111101101101111",
  1: "010110010010111",
  2: "110001010100111",
  3: "110001010001110",
  4: "101101111001001",
  5: "111100110001110",
  6: "011100111101111",
  7: "111001010010010",
  8: "111101111101111",
  9: "111101111001110",
  " ": "000000000000000",
  ".": "000000000000010",
  ",": "000000000010100",
  ":": "000010000010000",
  "-": "000000111000000",
  "/": "001001010100100",
  "+": "000010111010000",
  "#": "101111101111101",
  "(": "010100100100010",
  ")": "010001001001010",
  "'": "010010000000000",
  "%": "101001010100101",
  "&": "010101010101011",
  "=": "000111000111000",
  ">": "100010001010100",
  "<": "001010100010001",
  "!": "010010010000010",
  "*": "000101010101000",
};

// A stand-in block so a new punctuation mark still takes a letter's width
// instead of vanishing and pulling the word together.
const MISSING = "111101101101111";

// Nose points right. The left edge is the tail the rope leaves from.
// r fin, R rudder, d rudder shade, n stabilizer highlight, m stabilizer shade,
// H body highlight, B body, S belly, e stripe, f window frame, k glass glint,
// c glass, G nose, g nose shade, h wing highlight, W wing, u wing underside,
// T strut, O tire, o hub.
const PLANE_ROWS = [
  "......rr............................",
  ".....rRRr...........................",
  "....rRRRRr..........................",
  "...rrRRRRrr.........................",
  "...rdRRRRdr.........................",
  "..nHHHHHHHHHHHHHHH..................",
  ".nnHHHHHHHfkcccfHHHHHHHG............",
  ".nBBBBBBBBfccccfBBBBBBGGG...........",
  "BBBBBBBBBBfccccfBBBBBBGGggg.........",
  "BBBBBBBBBBeeeeeeBBBBBgg.............",
  "SSSSSSSSSSSSSSSSSSSSSS..............",
  "nnnnnnn..hhhhhhhhhhhh...............",
  "mmmmmmm.hWWWWWWWWWWWWh..............",
  "mmmmmmm.WWWWWWWWWWWWWW..............",
  "........uuuuuuuuuuuuuu..............",
  "...........TT....TT.................",
  "..........oOOo..oOOo................",
  "..........OOOO..OOOO................",
];

export const PLANE_COLORS = {
  fin: 0xf7f8fc,
  rudder: 0xd62828,
  rudderShade: 0x8d1c1c,
  stab: 0xffe08a,
  stabShade: 0xc89a10,
  highlight: 0xffffff,
  body: 0xe4eaf4,
  belly: 0xb7c3da,
  stripe: 0xd62828,
  frame: 0x05143a,
  glint: 0x9ad0f5,
  cockpit: 0x0d2a6b,
  nose: 0xfdd835,
  noseShade: 0xc89a10,
  wingHighlight: 0xfff6c8,
  wing: 0xf0c020,
  wingUnder: 0x8a6a12,
  strut: 0x90a4ae,
  tire: 0x212121,
  hub: 0xd5dbe3,
  outline: 0x142033,
  shadow: 0x0c1422,
  blade: 0x2c241c,
  rope: 0x6b4423,
  ropeLight: 0xc4a574,
  ropeDark: 0x4a2e18,
  knot: 0x3a2414,
};

const INK = {
  r: PLANE_COLORS.fin,
  R: PLANE_COLORS.rudder,
  d: PLANE_COLORS.rudderShade,
  n: PLANE_COLORS.stab,
  m: PLANE_COLORS.stabShade,
  H: PLANE_COLORS.highlight,
  B: PLANE_COLORS.body,
  S: PLANE_COLORS.belly,
  e: PLANE_COLORS.stripe,
  f: PLANE_COLORS.frame,
  k: PLANE_COLORS.glint,
  c: PLANE_COLORS.cockpit,
  G: PLANE_COLORS.nose,
  g: PLANE_COLORS.noseShade,
  h: PLANE_COLORS.wingHighlight,
  W: PLANE_COLORS.wing,
  u: PLANE_COLORS.wingUnder,
  T: PLANE_COLORS.strut,
  O: PLANE_COLORS.tire,
  o: PLANE_COLORS.hub,
};

// The same hexes as --mc-banner, --mc-banner-ink, and --mc-banner-border
// in globals.css. Reading the stylesheet from here would make the unit
// test depend on a document, and a second palette would drift from the frame.
const BANNER_THEMES = {
  Denver: { cloth: 0xfff3a0, ink: 0x3a3010, hem: 0xe0c060 },
  Austin: { cloth: 0xf4e6c8, ink: 0x3a2414, hem: 0xbf5700 },
  Tokyo: { cloth: 0xf7f4ee, ink: 0x1c2430, hem: 0xc9b062 },
  Flagstaff: { cloth: 0xf4e6d0, ink: 0x0c1422, hem: 0xf4a030 },
  Boston: { cloth: 0xefead7, ink: 0x252c45, hem: 0x652631 },
};

// Four poses. The ticker steps `now`, so the blades turn without a
// second sprite. A single pose would look like a stick on the nose.
// One cell wide on purpose. An outline around a thicker blade turned the
// propeller into two black blobs and covered the gold nose.
const PROP_FRAMES = [
  [[0, -6], [0, -5], [0, -4], [0, -3], [0, 3], [0, 4], [0, 5], [0, 6]],
  [[-4, -4], [-3, -3], [-2, -2], [2, 2], [3, 3], [4, 4]],
  [[3, 0], [4, 0], [5, 0], [6, 0]],
  [[-4, 4], [-3, 3], [-2, 2], [2, -2], [3, -3], [4, -4]],
];

const SPINNER = [[0, -1], [1, -1], [0, 0], [1, 0]];
const SPINNER_GLINT = [[0, -1]];

const PLANE_WIDTH = PLANE_ROWS[0].length;
for (const row of PLANE_ROWS) {
  if (row.length !== PLANE_WIDTH) throw new Error("Plane rows must be the same width.");
}

function shift(hex, delta) {
  const channels = [16, 8, 0].map((bit) => {
    const value = (hex >> bit) & 255;
    return Math.max(0, Math.min(255, value + delta));
  });
  return (channels[0] << 16) | (channels[1] << 8) | channels[2];
}

export function bannerPalette(theme) {
  const base = BANNER_THEMES[theme] || BANNER_THEMES.Denver;
  return {
    cloth: base.cloth,
    ink: base.ink,
    hem: base.hem,
    thread: shift(base.hem, 48),
    highlight: shift(base.cloth, 16),
    fold: shift(base.cloth, -18),
    shade: shift(base.cloth, -34),
    foldDark: shift(base.cloth, -52),
  };
}

export function flightDirection(direction) {
  if (direction === -1 || direction === "-1" || direction === "left") return -1;
  return 1;
}

function planeCells() {
  const cells = [];
  PLANE_ROWS.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      const ch = row[x];
      if (ch === "." || !INK[ch]) continue;
      cells.push({ x, y, color: INK[ch] });
    }
  });
  return cells;
}

function tailAndNose(cells) {
  let minX = Infinity;
  let maxX = -Infinity;
  for (const cell of cells) {
    if (cell.x < minX) minX = cell.x;
    if (cell.x > maxX) maxX = cell.x;
  }
  const rear = cells.filter((cell) => cell.x === minX).sort((a, b) => a.y - b.y);
  const tip = cells.filter((cell) => cell.x === maxX).sort((a, b) => a.y - b.y);
  return {
    tail: rear[Math.floor(rear.length / 2)],
    nose: tip[Math.floor(tip.length / 2)],
    minX,
    maxX,
  };
}

function glyphFor(ch) {
  return FONT[ch] || MISSING;
}

// One line, always. A second row put "TRIAL" under "LISTENING" on a
// phone, which read as a banner hanging down rather than cloth streaming
// back from the tail. The letters shrink, in whole cells, until the
// cloth, the rope, and the plane fit the view.
export function bannerLine(quote) {
  return String(quote || "").toUpperCase().replace(/\s+/g, " ").trim();
}

function bannerGrid(chars) {
  if (!chars) return { cols: 0, rows: 0 };
  return {
    cols: HEM * 2 + PAD * 2 + chars * ADVANCE,
    rows: HEM * 2 + PAD * 2 + GLYPH_H,
  };
}

function leadPixels(scale, noseX, tailX) {
  return (noseX - tailX + 1) * scale + PROP_REACH * scale;
}

// The free end flops by one cell. The end tied to the rope does not, or
// the knot would swim off the tow line. `fromTow` is 0 at the plane and
// 1 at the loose edge, and that swaps when the plane turns around.
function waveCells(col, cols, now, direction) {
  if (cols <= 1) return 0;
  const fromTow = direction === 1 ? (cols - 1 - col) / (cols - 1) : col / (cols - 1);
  const amp = fromTow * 1.15;
  return Math.round(Math.sin(col * 0.22 - now / 160) * amp);
}

// One offset for the whole letter. Rounding the wave once per column
// shifted a stroke by a whole cell while the column beside it stayed
// put, so an I on the slope drew shorter than the E next to it. The
// cloth under that letter uses the same offset. The step, if there is
// one, happens in the gap between letters.
function waveForColumn(col, cols, now, direction, chars) {
  const inner = col - (HEM + PAD);
  if (chars > 0 && inner >= 0) {
    const charIndex = Math.floor(inner / ADVANCE);
    const within = inner - charIndex * ADVANCE;
    if (charIndex < chars && within < GLYPH_W) {
      return waveCells(HEM + PAD + charIndex * ADVANCE + 1, cols, now, direction);
    }
  }
  return waveCells(col, cols, now, direction);
}

function clothColor(col, row, cols, rows, palette) {
  const hem = col === 0 || row === 0 || col === cols - 1 || row === rows - 1;
  if (hem) return (col + row) % 2 === 0 ? palette.hem : palette.thread;
  if (row === 1) return palette.highlight;
  const upper = row < rows * 0.5;
  const fold = Math.floor(col / 3) % 2 === 1;
  if (upper && fold) return palette.fold;
  if (upper) return palette.cloth;
  if (fold) return palette.foldDark;
  return palette.shade;
}

function planeScalesFor(screenW) {
  if (screenW >= 1000) return [DESK_SCALE, PHONE_SCALE, 2];
  return [PHONE_SCALE, 2];
}

// Largest plane first, then the largest letter size that still leaves
// the rope and the nose on screen. Letters never get chunkier than the
// plane, or the cloth would overpower the wings.
function chooseRig(width, quote, ends) {
  const line = bannerLine(quote);
  const grid = bannerGrid(line.length);
  let chosen = null;
  for (const scale of planeScalesFor(width)) {
    const lead = leadPixels(scale, ends.maxX, ends.minX);
    const rope = line ? ROPE_CELLS * scale : 0;
    for (let textScale = scale; textScale >= 1; textScale -= 1) {
      const bannerW = grid.cols * textScale;
      const rigW = lead + rope + bannerW;
      chosen = { scale, textScale, line, grid, bannerW, rope, rigW, lead };
      if (!line || rigW <= width - 4) return chosen;
    }
  }
  return chosen;
}

function propFrame(now) {
  const index = Math.floor(Math.abs(now) / 60) % PROP_FRAMES.length;
  return PROP_FRAMES[index];
}

export function flyoverLayout(spec) {
  const width = Number(spec?.width) || 0;
  const height = Number(spec?.height) || 0;
  const direction = flightDirection(spec?.direction);
  const progress = Math.min(1, Math.max(0, Number(spec?.progress) || 0));
  const now = Number(spec?.now) || 0;
  const theme = BANNER_THEMES[spec?.theme] ? spec.theme : "Denver";
  const cells = planeCells();
  const ends = tailAndNose(cells);
  if (width < 16 || height < 16) {
    return { direction, progress, now, theme, lines: [], scale: PHONE_SCALE, empty: true };
  }

  const chosen = chooseRig(width, spec?.quote, ends);
  const { scale, textScale, line, grid, bannerW, rope, rigW, lead } = chosen;
  const lines = line ? [line] : [];
  const bob = Math.round(Math.sin(progress * Math.PI * 2) * 2) * scale;
  // Clear of the MENU button, and still in the sky rather than on the roofs.
  const centerY = Math.round(Math.max(64, height * 0.14) + bob);
  const planeTop = Math.round(centerY - ends.tail.y * scale - scale / 2);

  // dir +1 flies right: the tail is the left edge and the banner is further left.
  // dir -1 flies left: the tail is the right edge and the banner is further right.
  const tailStart = direction === 1 ? -lead : width + lead;
  const tailEnd = direction === 1 ? width + rope + bannerW : -(rope + bannerW);
  const tailX = Math.round(tailStart + progress * (tailEnd - tailStart));
  const bannerX = direction === 1 ? tailX - rope - bannerW : tailX + rope;
  const bannerY = lines.length ? Math.round(centerY - (grid.rows * textScale) / 2) : centerY;

  const noseX = direction === 1 ? tailX + lead - PROP_REACH * scale : tailX - (lead - PROP_REACH * scale);
  const propTipX = direction === 1 ? tailX + lead : tailX - lead;

  return {
    empty: false,
    direction,
    progress,
    now,
    theme,
    scale,
    textScale,
    lines,
    rigW,
    centerY,
    planeTop,
    tailX,
    hook: { x: ends.minX, y: ends.tail.y },
    noseCell: ends.nose,
    tail: { x: tailX, y: centerY },
    nose: { x: noseX, y: centerY },
    propTip: { x: propTipX, y: centerY },
    banner: { x: bannerX, y: bannerY, w: bannerW, h: grid.rows * textScale, cols: grid.cols, rows: grid.rows },
    rope: lines.length
      ? {
          from: { x: tailX, y: centerY },
          to: { x: direction === 1 ? bannerX + bannerW : bannerX, y: centerY },
        }
      : null,
    plane: {
      x: direction === 1 ? tailX : tailX - (ends.maxX - ends.minX + 1) * scale,
      y: planeTop,
      w: (ends.maxX - ends.minX + 1) * scale,
      h: PLANE_ROWS.length * scale,
    },
  };
}

function cellRect(cellX, cellY, layout) {
  const { scale, tailX, planeTop, hook, direction } = layout;
  const forward = (cellX - hook.x) * scale;
  const y = planeTop + cellY * scale;
  const x = direction === 1 ? tailX + forward : tailX - forward - scale;
  return { x, y, w: scale, h: scale };
}

function pushCell(pixels, rect, color, alpha, kind, extra) {
  pixels.push({ ...rect, color, alpha, kind, ...extra });
}

function outlineOf(cells) {
  const filled = new Set(cells.map((cell) => `${cell.x},${cell.y}`));
  const seen = new Set();
  const edge = [];
  for (const cell of cells) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cell.x + dx;
      const y = cell.y + dy;
      const key = `${x},${y}`;
      if (filled.has(key) || seen.has(key)) continue;
      seen.add(key);
      edge.push({ x, y });
    }
  }
  return edge;
}

function emitPlane(pixels, layout) {
  const body = planeCells();
  const edge = outlineOf(body);
  for (const cell of body) {
    const rect = cellRect(cell.x, cell.y + 1, layout);
    pushCell(pixels, rect, PLANE_COLORS.shadow, 0.4, "shadow");
  }
  for (const cell of edge) {
    pushCell(pixels, cellRect(cell.x, cell.y, layout), PLANE_COLORS.outline, 1, "outline");
  }
  for (const cell of body) {
    pushCell(pixels, cellRect(cell.x, cell.y, layout), cell.color, 1, "body");
  }

  const hubX = layout.noseCell.x + 1;
  const hubY = layout.noseCell.y;
  const blades = propFrame(layout.now).map(([x, y]) => ({ x: hubX + x, y: hubY + y }));
  for (const cell of blades) {
    pushCell(pixels, cellRect(cell.x, cell.y, layout), PLANE_COLORS.blade, 1, "prop");
  }
  for (const [x, y] of SPINNER) {
    pushCell(pixels, cellRect(hubX + x, hubY + y, layout), PLANE_COLORS.nose, 1, "prop");
  }
  for (const [x, y] of SPINNER_GLINT) {
    pushCell(pixels, cellRect(hubX + x, hubY + y, layout), PLANE_COLORS.wingHighlight, 1, "prop");
  }
}

function emitRope(pixels, layout) {
  const rope = layout.rope;
  if (!rope) return;
  const span = Math.abs(rope.to.x - rope.from.x);
  const steps = Math.max(2, Math.round(span / layout.scale));
  const sag = layout.scale * 2;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = Math.round(rope.from.x + (rope.to.x - rope.from.x) * t);
    const y = Math.round(rope.from.y + (rope.to.y - rope.from.y) * t + Math.sin(t * Math.PI) * sag);
    const color = i % 3 === 0 ? PLANE_COLORS.ropeLight : PLANE_COLORS.rope;
    pushCell(pixels, { x, y, w: layout.scale, h: layout.scale }, color, 1, "rope");
    pushCell(
      pixels,
      { x, y: y + layout.scale, w: layout.scale, h: Math.max(1, Math.round(layout.scale / 2)) },
      PLANE_COLORS.ropeDark,
      1,
      "rope",
    );
  }
  // A knot at each end, so the line reads as tied on rather than drawn up to the pixels.
  for (const end of [rope.from, rope.to]) {
    pushCell(
      pixels,
      { x: end.x - layout.scale, y: end.y - Math.round(layout.scale / 2), w: layout.scale * 2, h: layout.scale * 2 },
      PLANE_COLORS.knot,
      1,
      "rope",
    );
  }
}

function emitBanner(pixels, layout) {
  const { banner, direction, now, textScale, lines, theme } = layout;
  if (!lines.length || banner.w <= 0) return;
  const palette = bannerPalette(theme);
  const { cols, rows } = banner;
  const chars = lines[0].length;
  const cell = textScale;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const wave = waveForColumn(col, cols, now, direction, chars);
      const x = banner.x + col * cell;
      const y = banner.y + (row + wave) * cell;
      pushCell(pixels, { x, y: y + cell, w: cell, h: cell }, PLANE_COLORS.shadow, 0.28, "shadow");
      pushCell(pixels, { x, y, w: cell, h: cell }, clothColor(col, row, cols, rows, palette), 1, "banner");
    }
  }

  const line = lines[0];
  for (let charIndex = 0; charIndex < line.length; charIndex += 1) {
    const ch = line[charIndex];
    const bits = glyphFor(ch);
    const originCol = HEM + PAD + charIndex * ADVANCE;
    const originRow = HEM + PAD;
    const wave = waveForColumn(originCol, cols, now, direction, chars);
    for (let bit = 0; bit < bits.length; bit += 1) {
      if (bits[bit] !== "1") continue;
      const col = originCol + (bit % GLYPH_W);
      const row = originRow + Math.floor(bit / GLYPH_W);
      pushCell(
        pixels,
        { x: banner.x + col * cell, y: banner.y + (row + wave) * cell, w: cell, h: cell },
        palette.ink,
        1,
        "text",
        { ch, index: charIndex },
      );
    }
  }
}

export function flyoverFrame(spec) {
  const layout = flyoverLayout(spec);
  const pixels = [];
  if (!layout.empty) {
    emitPlane(pixels, layout);
    emitBanner(pixels, layout);
    // After the cloth, so the rope stays visible where it meets the hem.
    emitRope(pixels, layout);
  }
  return { layout, pixels };
}

export function drawFlyover(g, spec) {
  const { pixels } = flyoverFrame(spec);
  let run = null;
  const flush = () => {
    if (!run) return;
    g.rect(run.x, run.y, run.w, run.h).fill(run.alpha === 1 ? { color: run.color } : { color: run.color, alpha: run.alpha });
    run = null;
  };
  for (const pix of pixels) {
    const same = run
      && run.color === pix.color
      && run.alpha === pix.alpha
      && run.y === pix.y
      && run.h === pix.h
      && run.x + run.w === pix.x;
    if (same) {
      run.w += pix.w;
      continue;
    }
    flush();
    run = { x: pix.x, y: pix.y, w: pix.w, h: pix.h, color: pix.color, alpha: pix.alpha };
  }
  flush();
}
