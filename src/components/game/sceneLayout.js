// The size of the city picture, and the math that turns a lot into pixels.
//
// The city used to be a 640×500 picture: each lot was 24 pixels wide and
// 12 tall, and one story was 3 pixels. This file doubles that. A phone
// still fits the whole diamond, because the picture and the lots grew by
// the same amount. The extra pixels are what windows, doors, and curbs
// are drawn with. Zooming to 1×, 2×, 3× then shows those pixels as solid
// blocks instead of blending them.
//
// Themes import this. They do not pick their own grid size, so Austin
// (when it exists) sits on the same streets as Denver.
//
// A city that outgrows the square keeps these lot pixels (HW, HH, STORY).
// frameForMap grows the picture around the ring and slides the far corner
// down onto the prairie. A city that still fits does not call that shift,
// so its picture stays 1280×1000.

export const SCENE_W = 1280;
export const SCENE_H = 1000;

// Origin of lot (0, 0). It sits near the middle of the picture so the
// diamond has sky above it and prairie below it.
export const OX = 640;
export const OY = 352;

// Where the painted sky stops and the prairie starts. CityView lines the
// flat full-screen ground up with this row.
export const HORIZON_Y = OY - 16;

// Half the width and half the height of one lot, in picture pixels.
// The 2:1 ratio is what makes the grid look isometric.
export const HW = 24;
export const HH = 12;

// One story, in picture pixels. A 10-story office is 60 pixels of wall.
export const STORY = 6;

// The Denver map is 7 blocks of 2 lots plus the road between them, which
// is 22 tiles on a side. gridFit watches this diamond, not the empty sky.
export const MAP_TILES = 22;

// Phones allow at least a 4096 texture. pixelScene.js uses the same cap
// for the sky picture. A ring past the square grows the ground picture
// until it would pass this, then the pen draws it smaller and the sprite
// is scaled back up so the lots still line up.
export const MAX_PICTURE = 4096;

// project() reads these. They stay at OX, OY unless a paint call is
// drawing a ring. withProjectFrame puts them back when the paint ends,
// so the next city that fits still starts at the same pixel.
let originX = OX;
let originY = OY;

export function project(u, v, z = 0) {
  return [originX + (u - v) * HW, originY + (u + v) * HH - z];
}

export function withProjectFrame(frame, fn) {
  const prevX = originX;
  const prevY = originY;
  originX = frame?.originX ?? OX;
  originY = frame?.originY ?? OY;
  try {
    return fn();
  } finally {
    originX = prevX;
    originY = prevY;
  }
}

// The square the painter should fill. A map with no u0/u1 is the original
// square, and the picture stays 1280×1000. A ring shifts the far corner
// down onto the prairie (the same row lot (0, 0) uses) so the new lots
// sit on the ground instead of in the sky. The old lots move down with
// that shift. Their grid coordinates do not change.
export function frameForMap(map) {
  const tiles = Number.isFinite(map?.tiles) ? map.tiles : MAP_TILES;
  const u0 = Number.isFinite(map?.u0) ? map.u0 : 0;
  const v0 = Number.isFinite(map?.v0) ? map.v0 : 0;
  const u1 = Number.isFinite(map?.u1) ? map.u1 : tiles;
  const v1 = Number.isFinite(map?.v1) ? map.v1 : tiles;
  const standard = u0 === 0 && v0 === 0 && u1 === tiles && v1 === tiles;
  if (standard) {
    return {
      standard: true,
      u0,
      v0,
      u1,
      v1,
      tiles,
      originX: OX,
      originY: OY,
      minX: 0,
      minY: 0,
      width: SCENE_W,
      height: SCENE_H,
      drawScale: 1,
      bounds: null,
    };
  }
  // Why the shift: the horizon is a fixed row in the sky picture. Without
  // this, the far side of a ring would be drawn above that row, in the sky.
  const originX = OX;
  const originY = OY - (u0 + v0) * HH;
  const point = (u, v, z = 0) => [originX + (u - v) * HW, originY + (u + v) * HH - z];
  const pts = [
    point(u0, v0),
    point(u1, v0),
    point(u0, v1),
    point(u1, v1),
    point(u0, v1, -24),
    point(u1, v1, -24),
    point(u1, v0, -24),
  ];
  let minX = 0;
  let minY = 0;
  let maxX = SCENE_W - 1;
  let maxY = SCENE_H - 1;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  // The far lots are short houses. This is still enough for a museum on
  // that row, so the roof is inside the picture.
  const roof = STORY * 18 + 8;
  minY -= roof;
  minX -= 16;
  maxX += 16;
  maxY += 8;
  minX = Math.floor(minX);
  minY = Math.floor(minY);
  maxX = Math.ceil(maxX);
  maxY = Math.ceil(maxY);
  const sceneW = Math.max(1, maxX - minX + 1);
  const sceneH = Math.max(1, maxY - minY + 1);
  let drawScale = 1;
  if (sceneW > MAX_PICTURE || sceneH > MAX_PICTURE) {
    drawScale = Math.min(MAX_PICTURE / sceneW, MAX_PICTURE / sceneH);
  }
  const width = Math.max(1, Math.round(sceneW * drawScale));
  const height = Math.max(1, Math.round(sceneH * drawScale));
  const back = point(u0, v0);
  const right = point(u1, v0);
  const left = point(u0, v1);
  const front = point(u1, v1);
  return {
    standard: false,
    u0,
    v0,
    u1,
    v1,
    tiles,
    originX,
    originY,
    minX,
    minY,
    width,
    height,
    drawScale,
    bounds: {
      left: left[0] - 8,
      right: right[0] + 8,
      top: back[1] - roof,
      bottom: front[1] + 28,
    },
  };
}

// Outer corners of the diamond. project(0, 0) is the back corner,
// project(tiles, 0) the right, project(0, tiles) the left, and
// project(tiles, tiles) the front.
export function cityDiamond(tiles = MAP_TILES) {
  const back = project(0, 0);
  const right = project(tiles, 0);
  const left = project(0, tiles);
  const front = project(tiles, tiles);
  return {
    left: left[0],
    right: right[0],
    top: back[1],
    bottom: front[1],
  };
}
