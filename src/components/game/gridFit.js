// Where the 1280×1000 city picture sits when the page opens, which scales a
// pinch is allowed to stop on, and how a zoom or a drag stays on screen.
//
// Covering the whole phone (scale by the taller side) zoomed the diamond
// until its left and right corners left the screen. The old canvas was only
// about as tall as this picture, so the width set the scale and the whole
// grid fit with a margin. This does that on purpose: fit the picture inside
// the view, never crop it. A tall phone is limited by the width. A short
// desktop window is limited by the height, so the front of the diamond is
// not cut off there either. The sky and ground behind it are a separate
// layer and are not scaled by this function.
//
// Pinching in past 1× snaps to 1, 2, 3… so each city pixel becomes a solid
// block of screen pixels. The opening fit is allowed to stay a fraction
// (about 0.30 on a 390px phone, because the picture is 1280 pixels wide).
// The diamond still fills the same fraction of the screen as the old
// 640-wide picture did. Zooming back out returns to that fit, centered,
// instead of stopping on 0.9 or 0.8. Same idea as brick-city's chooseScale:
// a whole-number scale is what keeps nearest-neighbor art crisp.
//
// The snap used to change only the scale. The picture is drawn as
// screen = pan + scene * zoom, so a bigger zoom with the same pan grows
// the city away from the top-left and the point between the fingers slides
// off that corner. placeZoom solves the pan so one scene pixel stays under
// the fingers, then clampCityPan keeps the diamond from leaving the view.
//
// A ring past the square is a bigger diamond. fitCityBounds fits that
// diamond, including the roof room and the lip, inside the phone or the
// desktop window. A city that still fits does not call it. Boston and the
// other themes keep gridPlacement or bostonOpening.

import { SCENE_H, SCENE_W, cityDiamond } from "./sceneLayout";

// Outer corners of the 22-tile diamond, in picture pixels. They come from
// the same project() the painter uses, so a change to the lot size moves
// the clamp with it. 22 is the map's tile count.
const DIAMOND = cityDiamond();
export const GRID_LEFT = DIAMOND.left;
export const GRID_RIGHT = DIAMOND.right;
export const GRID_TOP = DIAMOND.top;
export const GRID_BOTTOM = DIAMOND.bottom;

// The box clampCityPan watches. It is the diamond, not the full 1280×1000
// picture: the rest of that picture is sky and prairie, and the backdrop
// already covers those.
export const CITY_BOUNDS = {
  left: GRID_LEFT,
  right: GRID_RIGHT,
  top: GRID_TOP,
  bottom: GRID_BOTTOM,
};

// The old pinch cap. 6× is enough to read a window pixel and still leaves
// the city on the screen.
export const MAX_GRID_ZOOM = 6;

// After a pan or a zoom, this fraction of the view still has to show the
// diamond. 0.4 is a large slice of the phone, not a one-pixel sliver.
// A diamond smaller than that slice stays fully inside the view instead.
export const MIN_VISIBLE_FRACTION = 0.4;

// Fit a diamond that is larger than the 1280×1000 picture. The pads leave
// a strip of prairie at the sides and room for the rotate buttons under
// the lip, and the whole diamond stays on screen.
export function fitCityBounds(screenW, screenH, bounds) {
  const w = Math.max(1, screenW);
  const h = Math.max(1, screenH);
  const padX = Math.max(8, Math.round(w * 0.03));
  const padTop = Math.max(8, Math.round(h * 0.02));
  const padBottom = Math.min(110, Math.max(72, Math.round(h * 0.12)));
  const availW = Math.max(1, w - padX * 2);
  const availH = Math.max(1, h - padTop - padBottom);
  const cityW = Math.max(1, (bounds?.right ?? 0) - (bounds?.left ?? 0));
  const cityH = Math.max(1, (bounds?.bottom ?? 0) - (bounds?.top ?? 0));
  const scale = Math.min(availW / cityW, availH / cityH);
  const left = bounds?.left ?? 0;
  const right = bounds?.right ?? 0;
  const top = bounds?.top ?? 0;
  return {
    scale,
    x: (w - (left + right) * scale) / 2,
    y: padTop + (availH - cityH * scale) / 2 - top * scale,
  };
}

export function gridPlacement(screenW, screenH) {
  const w = Math.max(1, screenW);
  const h = Math.max(1, screenH);
  const scale = Math.min(w / SCENE_W, h / SCENE_H);
  return {
    scale,
    x: (w - SCENE_W * scale) / 2,
    y: (h - SCENE_H * scale) / 2,
  };
}

// Boston's opening camera. The shared fit centers the whole 1280×1000
// picture, and on a tall phone that leaves the diamond small, with a field
// of sand under it. This one sizes the diamond to the width and sits its
// front just above the buttons, so the shore (just above the back corner)
// stays on screen and the sand below the diamond does not. Other cities
// keep gridPlacement. The backdrop uses this same frame, or the shore and
// the roofs would not line up.
export function bostonOpening(screenW, screenH) {
  const w = Math.max(1, screenW);
  const h = Math.max(1, screenH);
  const diamondW = Math.max(1, GRID_RIGHT - GRID_LEFT);
  const skyBand = 220;
  const contentTop = Math.max(0, GRID_TOP - skyBand);
  const contentH = Math.max(1, GRID_BOTTOM - contentTop);
  const footer = Math.min(100, Math.max(64, h * 0.11));
  const scale = Math.min((w * 0.94) / diamondW, Math.max(0.05, h - footer - 12) / contentH);
  return {
    scale,
    x: (w - (GRID_LEFT + GRID_RIGHT) * scale) / 2,
    y: h - footer - GRID_BOTTOM * scale,
  };
}

// The ladder is the opening fit, then every whole number above it up to
// the cap. A fit of 0.61 becomes [0.61, 1, 2, 3, 4, 5, 6]. A fit of 1.8
// becomes [1.8, 2, 3, 4, 5, 6]. The fit itself is the only non-integer,
// and only because that is the scale that shows the whole city.
export function zoomSteps(fitScale, maxZoom = MAX_GRID_ZOOM) {
  const fit = Math.max(0.05, fitScale);
  const steps = [fit];
  const firstInteger = fit < 1 ? 1 : Math.floor(fit) + 1;
  for (let step = firstInteger; step <= maxZoom; step += 1) steps.push(step);
  return steps;
}

// direction +1 zooms in, -1 zooms out, one step on the ladder.
export function stepZoom(current, fitScale, direction, maxZoom = MAX_GRID_ZOOM) {
  const steps = zoomSteps(fitScale, maxZoom);
  if (direction > 0) return steps.find((step) => step > current + 1e-4) ?? steps[steps.length - 1];
  let previous = steps[0];
  for (const step of steps) {
    if (step < current - 1e-4) previous = step;
    else break;
  }
  return previous;
}

// screen = pan + scene * zoom, so the picture pixel under a finger is
// (finger - pan) / zoom. To change the scale and keep that pixel under
// the finger, pan' = finger - scene * nextZoom.
//
// Pass sceneX/sceneY when the gesture already knows which pixel to hold
// (a pinch remembers the pixel between the fingers at the start, and the
// midpoint can move). Omit them to hold whatever is under the focal point
// right now (one notch of the mouse wheel).
export function zoomAboutPoint({ panX, panY, zoom, nextZoom, focalX, focalY, sceneX, sceneY }) {
  const safeZoom = Math.abs(zoom) > 1e-6 ? zoom : 1;
  const sx = sceneX ?? (focalX - panX) / safeZoom;
  const sy = sceneY ?? (focalY - panY) / safeZoom;
  return {
    zoom: nextZoom,
    panX: focalX - sx * nextZoom,
    panY: focalY - sy * nextZoom,
    sceneX: sx,
    sceneY: sy,
  };
}

// Keep a substantial part of the diamond inside the view.
//
// The city's screen rect is pan + bounds * zoom. On each axis the overlap
// with the view has to be at least `keep` pixels. `keep` is 40% of that
// side of the view, but never more than the city and never more than the
// view: a city smaller than the slice stays fully on screen, and a city
// larger than the view can slide until only that slice remains.
// That last case is what stops a drag from parking the diamond past the edge.
function clampSpan(start, length, screen, minFraction) {
  const keep = Math.min(length, screen, Math.max(48, screen * minFraction));
  const minStart = keep - length;
  const maxStart = screen - keep;
  return Math.min(maxStart, Math.max(minStart, start));
}

export function clampCityPan({
  panX,
  panY,
  zoom,
  screenW,
  screenH,
  bounds = CITY_BOUNDS,
  minFraction = MIN_VISIBLE_FRACTION,
}) {
  const safeZoom = Math.abs(zoom) > 1e-6 ? zoom : 1;
  const width = Math.max(1, screenW);
  const height = Math.max(1, screenH);
  const cityW = Math.max(0, (bounds.right - bounds.left) * safeZoom);
  const cityH = Math.max(0, (bounds.bottom - bounds.top) * safeZoom);
  const left = panX + bounds.left * safeZoom;
  const top = panY + bounds.top * safeZoom;
  const clampedLeft = clampSpan(left, cityW, width, minFraction);
  const clampedTop = clampSpan(top, cityH, height, minFraction);
  return {
    panX: panX + (clampedLeft - left),
    panY: panY + (clampedTop - top),
  };
}

// One zoom step, as CityView applies it.
// Landing on the opening contain-fit recenters the picture. That scale is
// "show the whole city", so the corner under the fingers is not kept.
// Any other stop, including a snap to 1×, 2×, or 3×, holds the focal
// scene pixel and then clamps. The clamp can nudge the focal point when
// the fingers are over empty margin and the unclamped pan would leave
// the diamond short of the required overlap.
export function placeZoom({
  panX,
  panY,
  zoom,
  nextZoom,
  focalX,
  focalY,
  sceneX,
  sceneY,
  fitScale,
  fitX,
  fitY,
  screenW,
  screenH,
  bounds = CITY_BOUNDS,
  minFraction = MIN_VISIBLE_FRACTION,
}) {
  if (fitScale != null && Math.abs(nextZoom - fitScale) <= 1e-4) {
    return { zoom: fitScale, panX: fitX, panY: fitY };
  }
  const anchored = zoomAboutPoint({ panX, panY, zoom, nextZoom, focalX, focalY, sceneX, sceneY });
  const clamped = clampCityPan({
    panX: anchored.panX,
    panY: anchored.panY,
    zoom: nextZoom,
    screenW,
    screenH,
    bounds,
    minFraction,
  });
  return {
    zoom: nextZoom,
    panX: clamped.panX,
    panY: clamped.panY,
    sceneX: anchored.sceneX,
    sceneY: anchored.sceneY,
  };
}
