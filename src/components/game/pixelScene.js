// Paints the city into one picture.
//
// The picture is 1280×1000, twice the old 640×500 canvas. Pixi shows it
// as a single texture with nearest-neighbor scaling, so the blocks stay
// crisp and the static city is not redrawn every frame. What gets drawn
// (Denver's buildings, or Austin's) comes from themes/. This file only
// owns the sky, the camera-sized backdrop, and the order the lots are
// painted in. A theme may warm the sky. Denver does not, and that branch
// is skipped, so its picture stays the same. There is no lake painter.
// Austin used to have a ribbon around the diamond. The ribbon was full
// of gaps, and the gaps showed this pinned prairie, which does not zoom,
// so the shore looked like it jumped. A turn pulled the ribbon across
// the lots or off into a separate chunk. The ground stays dry.
//
// paintBackdrop is the sky, the mountains, and the ground. paintScene
// with gridOnly is the lots, roads, and buildings, and every other pixel
// in that picture is clear. CityView keeps the backdrop still and moves
// only the grid.
//
// A ring past the 22-tile square paints into a larger ground picture.
// The far corner is shifted onto the prairie first (frameForMap), so the
// new lots are not drawn in the sky. A city that still fits skips that
// and keeps the 1280×1000 buffer.
//
// Cars, pedestrians, dust, and the crane are not in this picture. They
// move every frame, so CityView draws them on top and leaves them out
// of sceneSignature.
//
// A view turn does not come through this file as a new save. CityView
// passes a copy whose lots are already moved, and viewQuarter on that
// copy turns the streets the same way. Depth is the moved lot's front
// corner, so a tower that rotated toward the camera is drawn later and
// covers the cars in front of it.

import { createPen, hex, mix, mul, rng } from "./pixelPen";
import { mirrorBuildingSprite } from "./rotation";
import { HORIZON_Y, SCENE_H, SCENE_W, frameForMap, withProjectFrame } from "./sceneLayout";
import { drawStreets } from "./streets";
import { themeFor } from "./themes";

export { HORIZON_Y, SCENE_H, SCENE_W, STORY, project } from "./sceneLayout";

// Phones allow at least a 4096×4096 texture. The city itself is 1280×1000
// (about 5 MB). The sky picture grows to cover a tall screen, and on a
// very wide monitor that growth used to pass 4096. Past that, WebGL
// refuses the upload and the mountains disappear. The flat color behind
// the sprite covers whatever we trim off.
export const MAX_TEXTURE = 4096;

function canvasFrom(data, width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;
  const image = ctx.createImageData(width, height);
  image.data.set(data);
  ctx.putImageData(image, 0, 0);
  return canvas;
}

// A theme can replace the clock sky with its own three stops: top, middle,
// horizon. Denver has no sky field, so this returns the keyframe color,
// same array, and the Nuggets blue stays pixel-identical. A single mix
// toward one peach was tried for Austin and the three stops collapsed
// into one gray. Separate stops keep a real gradient. Night blends toward
// the theme's night stops so the stars are not painted on a noon sky.
export function themeSkyStop(light, theme, band) {
  const fallback = light.sky[band];
  const spec = theme?.sky;
  if (!spec?.day || !Array.isArray(spec.day)) return fallback;
  const day = hex(spec.day[band]);
  const night = hex((spec.night || spec.day)[band]);
  const t = Math.min(1, Math.max(light.stars || 0, (light.windowLight || 0) * 0.45));
  return day.map((v, i) => Math.round(v + (night[i] - v) * t));
}

function skyAndLand(pen, light, theme) {
  const { width, height } = pen;
  const top = themeSkyStop(light, theme, 0);
  const mid = themeSkyStop(light, theme, 1);
  const horizon = themeSkyStop(light, theme, 2);
  const horizonY = Math.min(HORIZON_Y, height - 1);
  for (let y = 0; y < height; y += 1) {
    const t = Math.min(1, y / Math.max(1, horizonY));
    const c =
      t < 0.5
        ? top.map((v, i) => Math.round(v + (mid[i] - v) * (t * 2)))
        : mid.map((v, i) => Math.round(v + (horizon[i] - v) * ((t - 0.5) * 2)));
    const dither = y % 4 === 3;
    for (let x = 0; x < width; x += 1) {
      pen.put(x, y, dither && (x + y) % 2 === 0 ? c.map((v) => Math.min(255, v + 8)) : c);
    }
    if (y > horizonY) break;
  }
  if (light.stars > 0.2) {
    const star = rng(42);
    // Same density as the old 80 stars on a 640-wide picture.
    const n = Math.floor((width / 8) * light.stars);
    for (let i = 0; i < n; i += 1) {
      const x = Math.floor(star() * width);
      const y = Math.floor(star() * star() * (horizonY - 16));
      pen.put(x, y, star() > 0.3 ? [255, 255, 240] : [170, 190, 255]);
    }
  }
  if (light.sun?.visible) {
    const cx = Math.round(light.sun.x * width);
    const cy = Math.round(horizonY - 36 - Math.max(0, light.sun.alt) * 140);
    const col = light.sun.color;
    const r = 10;
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) if (dx * dx + dy * dy <= r * r) pen.put(cx + dx, cy + dy, col);
    }
  }
  if (light.moon?.visible && light.stars > 0.3) {
    const cx = Math.round(light.moon.x * width);
    const cy = Math.round(horizonY - 48 - Math.max(0, light.moon.alt) * 120);
    const r = 8;
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (dx * dx + dy * dy <= r * r && (dx + 4) ** 2 + dy * dy > 20) pen.put(cx + dx, cy + dy, light.moon.color);
      }
    }
  }
  const cloud =
    theme.sky?.cloud && (light.stars || 0) < 0.55 ? hex(theme.sky.cloud) : light.cloud || [244, 248, 252];
  const cr = rng(7);
  if (light.stars < 0.85) {
    for (let i = 0; i < 6; i += 1) {
      const cx = Math.floor(cr() * width);
      const cy = 24 + Math.floor(cr() * 96);
      for (let k = 0; k < 3; k += 1) {
        const ex = cx + Math.floor(cr() * 56) - 28;
        const ey = cy + Math.floor(cr() * 8) - 4;
        const rw = 12 + Math.floor(cr() * 16);
        pen.hline(ex - rw, ex + rw, ey, cloud);
        pen.hline(ex - rw + 6, ex + rw - 6, ey - 1, cloud);
        pen.hline(ex - rw + 10, ex + rw - 10, ey - 2, cloud);
      }
    }
  }

  // A theme may paint its own horizon. Tokyo, Flagstaff, and Boston do,
  // because the ridge below is always seven peaks: Denver's range, or
  // Austin's hills when the snow line is above them. Tokyo's horizon is a
  // painted skyline. Flagstaff's is the San Francisco Peaks. Boston's is
  // the Charles, the steeples, and the harbor. None of that is a seed
  // change. Omit drawHorizon and this ridge is what you get. The painter
  // gets picture pixels only. It does not see the view quarter, so a turn
  // cannot flip it.
  if (typeof theme.drawHorizon === "function") {
    theme.drawHorizon(pen, horizonY, light);
  } else {
    const mountains = theme.mountains;
    const rock = mul(hex(mountains.rock), light.mountain);
    const rockS = mul(hex(mountains.rockShade), light.mountain);
    const snow = mul(hex(mountains.snow), light.snow);
    const snowS = mul(hex(mountains.snowShade), light.snow);
    const foot = mul(hex(mountains.foothill), light.mountain);
    const footS = mul(hex(mountains.foothillShade), light.mountain);
    ridge(pen, mountains.main, horizonY + 12, rock, rockS, snow, snowS, mountains.snowline);
    ridge(pen, mountains.foothills, horizonY + 32, foot, footS, snow, snowS, mountains.snowline);
  }

  const ground = theme.ground;
  // Boston's far strip is the Charles, already painted by drawHorizon.
  // Covering it here put the dark green back between the bank and the
  // city. keepFar is unset everywhere else, so this loop still starts
  // on the horizon row and those prairies stay the same pixels.
  const kept = ground.keepFar ? ground.farUntil : 0;
  for (let y = horizonY + kept; y < height; y += 1) {
    const t = y - horizonY;
    const raw = t < ground.farUntil ? hex(ground.far) : t < ground.midUntil ? hex(ground.mid) : hex(ground.near);
    const c = mul(raw, light.ambient);
    for (let x = 0; x < width; x += 1) {
      pen.put(x, y, (x * 3 + y * 5) % 17 === 0 ? mix(c, 0.86) : c);
    }
  }
  // The prairie under the picture stays grass. A lake used to be painted
  // on this backdrop, and then on the ground picture. Both versions left
  // a ribbon that did not survive a zoom or a turn, so this loop does not
  // paint water. Boston's river is the far strip drawHorizon already
  // filled, and keepFar is what stops this loop from covering it.
}

function ridge(pen, spec, base, lit, shade, snowL, snowS, snowline) {
  const { width, height } = pen;
  const rand = rng(spec.seed);
  const peaks = [];
  for (let i = 0; i < 7; i += 1) {
    peaks.push({
      x: ((i + 0.3 + rand() * 0.4) * width) / 7,
      h: 0.45 + rand() * 0.55,
      w: 0.08 + rand() * 0.08,
    });
  }
  for (let x = 0; x < width; x += 1) {
    let env = 0;
    for (const pk of peaks) env = Math.max(env, pk.h - Math.abs(x - pk.x) / width / pk.w);
    const h = spec.hmin + (spec.hmax - spec.hmin) * Math.max(0, Math.min(1, env));
    const top = Math.round(base - h);
    const litSide = Math.sin(x * 0.05 + spec.seed) > 0;
    for (let y = Math.max(0, top); y < Math.min(height, base + 16); y += 1) {
      const alt = base - y;
      const snowy = alt > snowline && y - top < 8 + (alt - snowline) * 0.15;
      pen.put(x, y, snowy ? (litSide ? snowL : snowS) : litSide ? lit : shade);
    }
  }
}

function paintFloor(pen, city, light, theme) {
  // Streets and the lip only. There is no water pass before them.
  // A ribbon here used to hang past the diamond, and the clamp that
  // keeps a zoom on screen watches the diamond, not that ribbon, so
  // the water jumped away from the cursor.
  const ambient = light.ambient.map((v) => Math.max(0.25, Math.min(1.15, v)));
  const night = light.windowLight > 0.35;
  const streets = theme.drawStreets || drawStreets;
  streets(pen, city, theme, ambient, night);
  return { ambient, night };
}

function paintLots(pen, city, light, theme) {
  const { ambient, night } = paintFloor(pen, city, light, theme);

  const items = [];
  for (const b of city.buildings) items.push({ k: b.x + b.y, draw: () => theme.drawBuilding(pen, b, ambient, night) });
  for (const p of city.parks) items.push({ k: p.x + p.y + 0.01, draw: () => theme.drawPark(pen, p) });
  for (const l of city.landmarks) {
    if (l.key === "capitol") continue;
    items.push({ k: l.x + l.y + 0.02, draw: () => theme.drawLandmark(pen, l, ambient, night) });
  }
  for (const q of city.sideQuests) items.push({ k: q.x + q.y + 0.5, draw: () => theme.drawQuest(pen, q, ambient) });
  items.sort((a, b) => a.k - b.k);
  for (const item of items) item.draw();
}

function penFor(frame) {
  const data = new Uint8ClampedArray(frame.width * frame.height * 4);
  const space = frame.standard ? undefined : { minX: frame.minX, minY: frame.minY, scale: frame.drawScale };
  return { data, pen: createPen(data, frame.width, frame.height, space) };
}

export function paintScenePixels(city, light, options = {}) {
  const theme = themeFor(options.theme || city.theme || "Denver");
  const frame = frameForMap(city?.map);
  const draw = () => {
    const { data, pen } = penFor(frame);
    if (!options.gridOnly) skyAndLand(pen, light, theme);
    paintLots(pen, city, light, theme);
    return data;
  };
  return frame.standard ? draw() : withProjectFrame(frame, draw);
}

// Streets, lawns, and the lip under the diamond. No buildings. This picture
// stays at the back. Buildings are separate sprites so a tower in front of
// a car can cover the car.
export function paintGroundPixels(city, light, options = {}) {
  const theme = themeFor(options.theme || city.theme || "Denver");
  const frame = frameForMap(city?.map);
  const draw = () => {
    const { data, pen } = penFor(frame);
    paintFloor(pen, city, light, theme);
    return data;
  };
  // The standard frame does not move project(). Skipping the wrapper
  // keeps a city that fits on the same pixels as the 1280×1000 picture.
  return frame.standard ? draw() : withProjectFrame(frame, draw);
}

// How far in front something is. Larger means closer to the camera, and
// it is drawn later so it covers what is behind it. u + v is the same sum
// the painter already sorts by. A building's depth is its front corner,
// the edge nearest the camera, not the back corner: a car on the street
// behind that edge has a smaller sum and ends up behind the walls.
export function moverDepth(u, v) {
  return u + v;
}

export function propDepth(x, y, span = 1) {
  return x + y + span * 2;
}

// One graphics object per whole number of depth. A car at 20.4 is drawn
// in bucket 20, whose zIndex sits after a building at 20 and before a
// building at 21. 64 covers the 22-tile map with room for a 2-lot quest.
// A ring can sit at a negative u+v (the far side) or past 64 (the near
// side). The index is still the floored depth, so the half-step in front
// of a building stays the same. CityView makes a bucket when the index
// falls outside the original 64.
export const DEPTH_BUCKETS = 64;
export const DEPTH_MIN = -512;
export const DEPTH_MAX = 1024;

export function bucketIndex(depth) {
  if (!Number.isFinite(depth)) return 0;
  return Math.max(DEPTH_MIN, Math.min(DEPTH_MAX, Math.floor(depth)));
}

// The things that can stand in front of a car: buildings, landmarks,
// parks (the trees), and side quests. The capitol is a building, so it
// is not also in the landmark list.
export function listProps(city) {
  const props = [];
  // x and y are already the turned lot. Depth is that lot's front
  // corner (x + y + span * 2), which is the edge nearest the camera
  // after the turn. Sorting by the saved coordinates would stack a
  // tower that moved to the front behind the cars it should cover.
  // Ordinary buildings flip on the odd quarters. Landmarks do not:
  // their silhouette is how you tell them apart, and a flip would
  // reverse a clock or a sign.
  const mirrorBuildings = mirrorBuildingSprite(city?.viewQuarter || 0);
  for (const b of city.buildings || []) {
    props.push({
      id: `b:${b.id}`,
      depth: propDepth(b.x, b.y, 1),
      mirror: mirrorBuildings,
      sig: `${b.type}:${b.status}:${b.storiesBuilt}:${b.variant ?? ""}`,
      draw(pen, theme, ambient, night) {
        theme.drawBuilding(pen, b, ambient, night);
      },
    });
  }
  for (const l of city.landmarks || []) {
    if (l.key === "capitol") continue;
    props.push({
      id: `l:${l.key}:${l.x}:${l.y}`,
      depth: propDepth(l.x, l.y, 1),
      mirror: false,
      sig: l.key,
      draw(pen, theme, ambient, night) {
        theme.drawLandmark(pen, l, ambient, night);
      },
    });
  }
  for (const p of city.parks || []) {
    props.push({
      id: `p:${p.x}:${p.y}:${p.name}`,
      depth: propDepth(p.x, p.y, 1),
      mirror: false,
      sig: p.name,
      draw(pen, theme) {
        theme.drawPark(pen, p);
      },
    });
  }
  for (const q of city.sideQuests || []) {
    props.push({
      id: `q:${q.name}`,
      depth: propDepth(q.x, q.y, 2),
      mirror: false,
      sig: q.name,
      draw(pen, theme, ambient) {
        theme.drawQuest(pen, q, ambient);
      },
    });
  }
  return props;
}

// One reused buffer for every prop. Cleared only where the last prop
// drew, so cutting 100 buildings out does not mean wiping a 1280×1000
// picture 100 times.
let scratchPen = null;
let scratchKey = "";
function propPen(frame) {
  const key = frame.standard ? "base" : `${frame.width}x${frame.height}:${frame.minX},${frame.minY},${frame.drawScale}`;
  if (!scratchPen || scratchKey !== key) {
    scratchKey = key;
    const space = frame.standard ? undefined : { minX: frame.minX, minY: frame.minY, scale: frame.drawScale };
    scratchPen = createPen(new Uint8ClampedArray(frame.width * frame.height * 4), frame.width, frame.height, space);
  }
  return scratchPen;
}

export function paintPropPixels(prop, light, themeName = "Denver", map) {
  const theme = themeFor(themeName);
  const frame = frameForMap(map);
  const draw = () => {
    const pen = propPen(frame);
    const ambient = light.ambient.map((v) => Math.max(0.25, Math.min(1.15, v)));
    const night = light.windowLight > 0.35;
    prop.draw(pen, theme, ambient, night);
    const rect = pen.dirtyRect();
    if (!rect) {
      pen.clearDirty();
      return null;
    }
    const copy = new Uint8ClampedArray(rect.w * rect.h * 4);
    const { data, width } = pen;
    for (let row = 0; row < rect.h; row += 1) {
      const src = ((rect.y + row) * width + rect.x) * 4;
      copy.set(data.subarray(src, src + rect.w * 4), row * rect.w * 4);
    }
    pen.clearDirty();
    // The crop is in scene pixels so the sprite sits on the same lot as
    // the ground. A standard city has min 0 and scale 1, so this is the
    // buffer rectangle the painter has always returned.
    const scale = frame.drawScale || 1;
    return {
      x: frame.minX + rect.x / scale,
      y: frame.minY + rect.y / scale,
      w: rect.w,
      h: rect.h,
      data: copy,
    };
  };
  return frame.standard ? draw() : withProjectFrame(frame, draw);
}

export function paintBackdropPixels(light, themeName = "Denver") {
  const theme = themeFor(themeName);
  const data = new Uint8ClampedArray(SCENE_W * SCENE_H * 4);
  const pen = createPen(data, SCENE_W, SCENE_H);
  skyAndLand(pen, light, theme);
  return data;
}

export function fitBackdropExtras(extraTop, extraBottom, extraLeft, extraRight) {
  let top = Math.max(0, extraTop | 0);
  let bottom = Math.max(0, extraBottom | 0);
  let left = Math.max(0, extraLeft | 0);
  let right = Math.max(0, extraRight | 0);
  const trim = (a, b, limit) => {
    const over = a + b - limit;
    if (over <= 0) return [a, b];
    const cutA = Math.min(a, Math.ceil(over / 2));
    return [a - cutA, Math.max(0, b - (over - cutA))];
  };
  [left, right] = trim(left, right, MAX_TEXTURE - SCENE_W);
  [top, bottom] = trim(top, bottom, MAX_TEXTURE - SCENE_H);
  return { top, bottom, left, right };
}

// The same sky and prairie, with extra rows and columns so the texture
// reaches the edges of a tall or wide screen. The 1280×1000 picture stays
// in the middle and lines up with the grid.
export function paintExtendedBackdropPixels(light, extraTop, extraBottom, extraLeft, extraRight, themeName = "Denver") {
  const theme = themeFor(themeName);
  const { top, bottom, left, right } = fitBackdropExtras(extraTop, extraBottom, extraLeft, extraRight);
  const width = SCENE_W + left + right;
  const height = SCENE_H + top + bottom;
  const data = new Uint8ClampedArray(width * height * 4);
  const pen = createPen(data, width, height);
  const skyTop = themeSkyStop(light, theme, 0);
  for (let y = 0; y < top; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dither = y % 4 === 3 && (x + y) % 2 === 0;
      pen.put(x, y, dither ? skyTop.map((v) => Math.min(255, v + 8)) : skyTop);
    }
  }

  const ambient = light.ambient.map((v) => Math.max(0.25, Math.min(1.15, v)));
  const base = paintBackdropPixels(light, theme.id);
  for (let y = 0; y < SCENE_H; y += 1) {
    for (let x = 0; x < SCENE_W; x += 1) {
      const i = (y * SCENE_W + x) * 4;
      pen.put(x + left, y + top, [base[i], base[i + 1], base[i + 2]]);
    }
    if (y >= HORIZON_Y) {
      const t = y - HORIZON_Y;
      const ground = theme.ground;
      // Same skip as the picture itself. Filling the side columns with
      // the far green left a dark stripe past each edge of the river on
      // a wide window. extendHorizon paints the water into the gap.
      if (!(ground.keepFar && t < ground.farUntil)) {
        const raw = t < ground.farUntil ? hex(ground.far) : t < ground.midUntil ? hex(ground.mid) : hex(ground.near);
        const c = mul(raw, ambient);
        for (let x = 0; x < left; x += 1) pen.put(x, y + top, (x * 3 + y * 5) % 17 === 0 ? mix(c, 0.86) : c);
        for (let x = 0; x < right; x += 1) {
          const sx = left + SCENE_W + x;
          pen.put(sx, y + top, (sx * 3 + y * 5) % 17 === 0 ? mix(c, 0.86) : c);
        }
      }
    } else {
      const leftEdge = [base[y * SCENE_W * 4], base[y * SCENE_W * 4 + 1], base[y * SCENE_W * 4 + 2]];
      const rightIndex = (y * SCENE_W + SCENE_W - 1) * 4;
      const rightEdge = [base[rightIndex], base[rightIndex + 1], base[rightIndex + 2]];
      for (let x = 0; x < left; x += 1) pen.put(x, y + top, leftEdge);
      for (let x = 0; x < right; x += 1) pen.put(left + SCENE_W + x, y + top, rightEdge);
    }
  }

  // Boston's shore, Flagstaff's pines, and Tokyo's far houses are strips
  // that continue past the picture. Copying the edge pixel cut them off
  // and left bare sky on a wide window. This paints the same strips into
  // the side columns. It does not see the view quarter, so a turn still
  // cannot flip them. Denver and Austin keep the edge copy.
  if (typeof theme.extendHorizon === "function") {
    theme.extendHorizon(pen, HORIZON_Y + top, light, -left);
  }

  // The rows under the picture are prairie. Extending a lake into these
  // rows is what filled the bottom of a tall phone with water, which is
  // why a city does not get a ribbon here either.
  const ground = mul(hex(theme.ground.near), ambient);
  for (let y = 0; y < bottom; y += 1) {
    const sceneY = SCENE_H + y;
    for (let x = 0; x < width; x += 1) {
      pen.put(x, top + SCENE_H + y, (x * 3 + sceneY * 5) % 17 === 0 ? mix(ground, 0.86) : ground);
    }
  }
  return { data, width, height, top, bottom, left, right };
}

export function paintBackdrop(light, themeName) {
  return canvasFrom(paintBackdropPixels(light, themeName), SCENE_W, SCENE_H);
}

export function paintExtendedBackdrop(light, extraTop, extraBottom, extraLeft, extraRight, themeName) {
  const picture = paintExtendedBackdropPixels(light, extraTop, extraBottom, extraLeft, extraRight, themeName);
  return canvasFrom(picture.data, picture.width, picture.height);
}

export function paintScene(city, light, options = {}) {
  const frame = frameForMap(city?.map);
  return canvasFrom(paintScenePixels(city, light, options), frame.width, frame.height);
}

export function sceneSignature(city, phase, themeName = "Denver") {
  if (!city) return "";
  const buildings = city.buildings.map((b) => `${b.id}:${b.status}:${b.storiesBuilt}`).join(";");
  const marks = city.landmarks.map((l) => l.key).join(",");
  const quests = city.sideQuests.map((q) => q.name).join(",");
  // Transit, streak vehicles, and pedestrians are left out on purpose.
  // CityView redraws them every frame on the overlay. A moving car or a
  // walker must not throw away the cached city texture. The theme is
  // included so swapping Denver for Austin repaints without a story change.
  return `${themeName}|${phase}|${buildings}|${marks}|${city.parks.length}|${quests}`;
}
