// The banner has to stay behind the tail, and the letters have to stay
// readable, including when the plane flies the other way. CityView only
// paints what this returns, so the test does not need a canvas or Pixi.

import { describe, expect, it } from "vitest";
import {
  PLANE_COLORS,
  bannerPalette,
  drawFlyover,
  flightDirection,
  flyoverFrame,
  bannerLine,
} from "./planeBanner.js";

const LONGEST = "Checking Max Joliffe Unsolicited Memes";

function frame(overrides) {
  return flyoverFrame({
    width: 390,
    height: 780,
    progress: 0.5,
    quote: "Flat white at Novo",
    now: 0,
    theme: "Denver",
    direction: 1,
    ...overrides,
  });
}

function xs(pixels, pred) {
  return pixels.filter(pred).map((pixel) => pixel.x);
}

describe("flyoverLayout", () => {
  it("tows the banner behind the tail and faces the direction of travel", () => {
    for (const direction of [1, -1]) {
      const { layout, pixels } = frame({ direction, quote: "Lab" });
      const noseXs = xs(pixels, (pixel) => pixel.kind === "body" && pixel.color === PLANE_COLORS.noseShade);
      const rudderXs = xs(pixels, (pixel) => pixel.kind === "body" && pixel.color === PLANE_COLORS.rudder);
      expect(noseXs.length).toBeGreaterThan(0);
      expect(rudderXs.length).toBeGreaterThan(0);
      if (direction === 1) {
        expect(layout.nose.x).toBeGreaterThan(layout.tail.x);
        expect(layout.banner.x + layout.banner.w).toBeLessThanOrEqual(layout.tail.x - layout.scale);
        expect(Math.max(...noseXs)).toBeGreaterThan(Math.max(...rudderXs));
        expect(layout.propTip.x).toBeGreaterThan(layout.nose.x);
      } else {
        expect(layout.nose.x).toBeLessThan(layout.tail.x);
        expect(layout.banner.x).toBeGreaterThanOrEqual(layout.tail.x + layout.scale);
        expect(Math.min(...noseXs)).toBeLessThan(Math.min(...rudderXs));
        expect(layout.propTip.x).toBeLessThan(layout.nose.x);
      }
      expect(layout.rope.from.x).toBe(layout.tail.x);
      expect(layout.rope.to.x).toBe(direction === 1 ? layout.banner.x + layout.banner.w : layout.banner.x);
      const bannerMid = layout.banner.y + layout.banner.h / 2;
      expect(Math.abs(bannerMid - layout.tail.y)).toBeLessThanOrEqual(layout.scale);
      const overlap = Math.min(layout.banner.y + layout.banner.h, layout.plane.y + layout.plane.h)
        - Math.max(layout.banner.y, layout.plane.y);
      expect(overlap).toBeGreaterThan(layout.scale * 4);
    }
  });

  it("keeps every quote on one line, towed behind the plane, on a 390px screen", () => {
    for (const quote of ["Listening to Free Trial", LONGEST]) {
      const { layout } = frame({ quote });
      expect(layout.lines).toEqual([quote.toUpperCase()]);
      expect(layout.rigW).toBeLessThanOrEqual(390);
      expect(layout.banner.x).toBeGreaterThanOrEqual(0);
      expect(layout.propTip.x).toBeLessThanOrEqual(390);
      expect(layout.banner.x + layout.banner.w).toBeLessThanOrEqual(layout.tail.x);
      expect(layout.scale).toBeGreaterThanOrEqual(2);
    }
  });

  it("uses each city's banner colors and the same plane", () => {
    const cockpits = [];
    const cloths = [];
    for (const theme of ["Denver", "Austin", "Tokyo", "Flagstaff", "Boston"]) {
      const { pixels } = frame({ theme });
      const palette = bannerPalette(theme);
      expect(pixels.some((pixel) => pixel.kind === "banner" && pixel.color === palette.cloth)).toBe(true);
      expect(pixels.some((pixel) => pixel.kind === "banner" && pixel.color === palette.hem)).toBe(true);
      expect(pixels.some((pixel) => pixel.kind === "text" && pixel.color === palette.ink)).toBe(true);
      cockpits.push(pixels.some((pixel) => pixel.kind === "body" && pixel.color === PLANE_COLORS.cockpit));
      cloths.push(palette.cloth);
    }
    expect(cockpits).toEqual([true, true, true, true, true]);
    expect(new Set(cloths).size).toBe(5);
  });
});

describe("banner reading", () => {
  it("draws letters left to right and does not mirror them when the plane turns", () => {
    for (const direction of [1, -1]) {
      const { pixels } = frame({ direction, quote: "Lab", now: 0 });
      const text = pixels.filter((pixel) => pixel.kind === "text");
      const span = (index) => {
        const col = text.filter((pixel) => pixel.index === index).map((pixel) => pixel.x);
        return [Math.min(...col), Math.max(...col)];
      };
      expect(span(0)[1]).toBeLessThan(span(1)[0]);
      expect(span(1)[1]).toBeLessThan(span(2)[0]);
      const letter = text.filter((pixel) => pixel.index === 0);
      const columns = [...new Set(letter.map((pixel) => pixel.x))].sort((a, b) => a - b);
      const left = letter.filter((pixel) => pixel.x === columns[0]).length;
      const right = letter.filter((pixel) => pixel.x === columns[columns.length - 1]).length;
      expect(left).toBeGreaterThan(right);
    }
  });

  it("keeps the hash, percent, and star from the quote list", () => {
    const { pixels } = frame({ quote: "S#*% posting" });
    for (const ch of ["S", "#", "%", "*"]) {
      expect(pixels.some((pixel) => pixel.kind === "text" && pixel.ch === ch)).toBe(true);
    }
  });
});

describe("motion and detail", () => {
  it("spins the propeller and ripples the free end of the cloth", () => {
    const first = frame({ now: 0 });
    // 90ms is the next blade pose, and it is also far enough along the
    // slow cloth wave for the free end to have moved by a cell.
    const later = frame({ now: 90 });
    const prop = (pixels) => pixels
      .filter((pixel) => pixel.kind === "prop" && pixel.color === PLANE_COLORS.blade)
      .map((pixel) => `${pixel.x},${pixel.y}`)
      .join("|");
    expect(prop(first.pixels)).not.toBe(prop(later.pixels));

    const columnYs = (pixels, x) => pixels
      .filter((pixel) => pixel.kind === "banner" && pixel.x === x)
      .map((pixel) => pixel.y)
      .sort((a, b) => a - b)
      .join(",");
    const freeX = first.layout.banner.x;
    const towX = first.layout.banner.x + first.layout.banner.w - first.layout.textScale;
    expect(columnYs(first.pixels, freeX)).not.toBe(columnYs(later.pixels, freeX));
    expect(columnYs(first.pixels, towX)).toBe(columnYs(later.pixels, towX));
  });

  it("sags the rope and draws the parts that have to read at phone size", () => {
    const { layout, pixels } = frame();
    const rope = pixels.filter((pixel) => pixel.kind === "rope");
    expect(rope.length).toBeGreaterThan(0);
    const midX = (layout.rope.from.x + layout.rope.to.x) / 2;
    const nearest = rope.reduce((best, pixel) => (Math.abs(pixel.x - midX) < Math.abs(best.x - midX) ? pixel : best));
    expect(nearest.y).toBeGreaterThan(layout.tail.y);
    for (const color of [
      PLANE_COLORS.cockpit,
      PLANE_COLORS.glint,
      PLANE_COLORS.wingHighlight,
      PLANE_COLORS.wingUnder,
      PLANE_COLORS.rudder,
      PLANE_COLORS.stab,
      PLANE_COLORS.strut,
      PLANE_COLORS.tire,
      PLANE_COLORS.outline,
    ]) {
      expect(pixels.some((pixel) => pixel.color === color)).toBe(true);
    }
    expect(pixels.some((pixel) => pixel.kind === "shadow" && pixel.alpha < 1)).toBe(true);
    const bannerColors = new Set(pixels.filter((pixel) => pixel.kind === "banner").map((pixel) => pixel.color));
    expect(bannerColors.size).toBeGreaterThan(2);
  });

  it("paints through the same rect fill the rest of the overlay uses", () => {
    const rects = [];
    const graphics = {
      rect(x, y, w, h) {
        return { fill(style) { rects.push({ x, y, w, h, ...style }); } };
      },
    };
    drawFlyover(graphics, {
      width: 390,
      height: 780,
      progress: 0.5,
      quote: "Lab",
      now: 0,
      theme: "Austin",
    });
    expect(rects.length).toBeGreaterThan(10);
    expect(rects.some((rect) => rect.color === bannerPalette("Austin").ink)).toBe(true);
    expect(rects.every((rect) => rect.w > 0 && rect.h > 0)).toBe(true);
  });
});

describe("banner letters", () => {
  it("uppercases the quote and does not wrap it", () => {
    expect(bannerLine("  flat   white ")).toBe("FLAT WHITE");
    expect(bannerLine(LONGEST)).toBe(LONGEST.toUpperCase());
    expect(bannerLine("")).toBe("");
  });

  it("gives every letter in LISTENING the same box, even while the cloth ripples", () => {
    for (const now of [0, 90, 200, 400]) {
      const { pixels, layout } = frame({ quote: "Listening to Free Trial", now, width: 390 });
      const text = pixels.filter((pixel) => pixel.kind === "text" && pixel.ch !== " ");
      const boxes = [];
      for (const index of new Set(text.map((pixel) => pixel.index))) {
        const ink = text.filter((pixel) => pixel.index === index);
        const glyph = ink[0].ch;
        if (!"LISTENING".includes(glyph)) continue;
        const x0 = Math.min(...ink.map((pixel) => pixel.x));
        const y0 = Math.min(...ink.map((pixel) => pixel.y));
        const x1 = Math.max(...ink.map((pixel) => pixel.x + pixel.w));
        const y1 = Math.max(...ink.map((pixel) => pixel.y + pixel.h));
        boxes.push({ w: x1 - x0, h: y1 - y0 });
        expect(ink.every((pixel) => pixel.w === layout.textScale && pixel.h === layout.textScale)).toBe(true);
      }
      expect(boxes.length).toBeGreaterThan(3);
      expect(new Set(boxes.map((box) => `${box.w}x${box.h}`)).size).toBe(1);
      expect(boxes[0].w).toBe(3 * layout.textScale);
      expect(boxes[0].h).toBe(5 * layout.textScale);
    }
  });

  it("treats an unknown direction as flying right", () => {
    expect(flightDirection(undefined)).toBe(1);
    expect(flightDirection("left")).toBe(-1);
    expect(flightDirection(-1)).toBe(-1);
  });
});
