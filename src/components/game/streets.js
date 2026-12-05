// Roads, curbs, and sidewalks. The map decides which lots are streets
// (rules.js, via the city object). This file only paints them.
//
// A theme supplies the colors. Austin can pass different asphalt and
// a different sidewalk, or replace this function entirely, without the
// street grid changing.
//
// viewQuarter on the city is a camera turn, not a new map. Each lot is
// drawn at the turned cell, and the lane dashes follow that same turn,
// so a car on the rotated road is still on asphalt. Quarter 0 uses the
// original coordinates and the original flat dashes.
//
// map.u0, v0, u1, v1 are the painted square. They are 0 and tiles until
// a ring is added. The lip is drawn on that outer edge, so a bigger city
// still sits on the ground. The turn still uses map.tiles as the center,
// not the ring, so the original blocks spin in place.

import { hex, mul } from "./pixelPen";
import { rotateGridPoint, rotateLot } from "./rotation";
import { project } from "./sceneLayout";

// How far the asphalt sits inside the lot, as a fraction of the lot.
// 0.30 leaves a sidewalk about 7 picture pixels wide. On a phone that
// is about two screen pixels, which is the smallest band that still
// reads as a sidewalk when the whole city is on screen. The curb is
// the darker ring between the sidewalk and the asphalt.
const CURB = 0.26;
const ASPHALT = 0.38;

// A turned dash is a short diagonal. The unturned one is a flat hline,
// which is what the city has always drawn, so quarter 0 stays put.
function dashLine(pen, a, b, color, thick) {
  const steps = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1])));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = a[0] + (b[0] - a[0]) * t;
    const y = a[1] + (b[1] - a[1]) * t;
    pen.put(x, y, color);
    if (thick) pen.put(x, y - 1, color);
  }
}

// A negative tile is a road on the same every-third-tile rule. For a
// tile that is already 0 or more, this is the same test as `n % period`.
function axisRoad(n, period) {
  if (n >= 0) return n % period === 0;
  return ((n % period) + period) % period === 0;
}

// JavaScript's % keeps the sign of the left side, so a lot at u = -2
// would look up grass[-1] and the paint would throw. The original square
// is never negative, so those lawns stay on the same color.
function posMod(n, m) {
  if (n >= 0) return n % m;
  return ((n % m) + m) % m;
}

export function drawStreets(pen, city, theme, ambient, night) {
  const tiles = city.map.tiles;
  const period = city.map.period;
  const u0 = Number.isFinite(city.map.u0) ? city.map.u0 : 0;
  const v0 = Number.isFinite(city.map.v0) ? city.map.v0 : 0;
  const u1 = Number.isFinite(city.map.u1) ? city.map.u1 : tiles;
  const v1 = Number.isFinite(city.map.v1) ? city.map.v1 : tiles;
  const quarter = city.viewQuarter || 0;
  // The lip under the near edge stays on the camera side at every
  // quarter. It is what keeps the city from looking like it floats.
  // It is the skirt, tan or sand, not a shore. There is no water to
  // send around the diamond when the view turns.
  const at = (u, v) => {
    if (!quarter) return [u, v];
    return rotateGridPoint(u, v, quarter, tiles);
  };
  const cell = (u, v) => {
    if (!quarter) return [u, v];
    return rotateLot(u, v, quarter, tiles, 1);
  };
  const grass = theme.grass.map((c) => mul(hex(c), ambient));
  const road = mul(hex(night ? theme.road.night : theme.road.day), ambient);
  const walk = mul(hex(night ? theme.sidewalk.night : theme.sidewalk.day), ambient);
  const curb = mul(hex(night ? theme.curb.night : theme.curb.day), ambient);
  const dash = hex(night ? theme.lane.night : theme.lane.day);
  const cross = hex(theme.crosswalk);
  const skirt = theme.skirt.map((c) => mul(hex(c), ambient));

  // The front lip of the diamond. Two faces, so the city sits on the
  // prairie instead of floating. The drop is 20 picture pixels, double
  // the old 10, so the lip stays the same thickness on a phone.
  // On the original map u0 and v0 are 0 and u1 and v1 are tiles, so these
  // two faces are the lip the city has always had.
  pen.fillPoly(
    [project(u0, v1, 0), project(u1, v1, 0), project(u1, v1, -20), project(u0, v1, -20)],
    skirt[0],
  );
  pen.fillPoly(
    [project(u1, v1, 0), project(u1, v0, 0), project(u1, v0, -20), project(u1, v1, -20)],
    skirt[1],
  );

  for (let v = v0; v < v1; v += 1) {
    for (let u = u0; u < u1; u += 1) {
      const roadU = axisRoad(u, period);
      const roadV = axisRoad(v, period);
      const [cu, cv] = cell(u, v);
      if (!roadU && !roadV) {
        const lawn = grass[posMod(u * 3 + v, grass.length)];
        pen.diamond(cu, cv, lawn);
        // A couple of darker tufts so an empty lot is not one flat color
        // once you zoom in. They are one pixel, so they disappear into
        // the lawn when the whole city is fit on a phone.
        if ((u * 5 + v * 3) % 7 === 0) {
          const [gx, gy] = at(u + 0.32, v + 0.62);
          const [tx, ty] = project(gx, gy);
          pen.put(tx, ty, mul(lawn, [0.82, 0.86, 0.78]));
          pen.put(tx + 1, ty, mul(lawn, [1.08, 1.12, 1]));
        }
        continue;
      }
      pen.diamond(cu, cv, walk);
      pen.insetDiamond(cu, cv, CURB, curb);
      pen.insetDiamond(cu, cv, ASPHALT, road);
      const intersection = roadU && roadV;
      const mark = (u0, v0, u1, v1, color, thick) => {
        const [p, q] = [at(u0, v0), at(u1, v1)];
        const a = project(p[0], p[1]);
        const b = project(q[0], q[1]);
        if (!quarter) {
          pen.hline(a[0], b[0], a[1], color);
          if (thick) pen.hline(a[0], b[0], a[1] - 1, color);
        } else {
          dashLine(pen, a, b, color, thick);
        }
      };
      if (!intersection && roadV) {
        mark(u + 0.32, v + 0.5, u + 0.68, v + 0.5, dash, true);
      } else if (!intersection && roadU) {
        mark(u + 0.5, v + 0.32, u + 0.5, v + 0.68, dash, true);
      } else if (u > u0 && v > v0 && u < u1 - 1 && v < v1 - 1) {
        // Short pale stripes, not a solid white X. A solid mark turned
        // the whole intersection into a bright blob at phone size.
        for (let s = 0; s < 3; s += 1) {
          mark(u + 0.3 + s * 0.14, v + 0.42, u + 0.42 + s * 0.14, v + 0.58, cross, false);
        }
      }
    }
  }
}
