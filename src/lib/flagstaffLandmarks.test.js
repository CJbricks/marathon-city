// Flagstaff's two extra landmarks. Denver's replay is the control: the
// same log must come back without Heritage Square, without the Skydome,
// and without Austin's library, gallery, or bakery. Tokyo's replay must
// not grow either Flagstaff landmark. The Weatherford is still the shared
// capitol slot at 250 miles. Heritage Square uses that same number and
// its own lot.
//
// The numbers under test are rules.cities.Flagstaff.landmarks. A second
// check edits each number and replays, so a hardcoded 250 or 500 in
// simulate.js would fail one of the two.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import rules from "./rules.js";
import { parseActivityFile, simulate } from "./simulate.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const demo = parseActivityFile(readFileSync(join(root, "prototype/activities.txt"), "utf8"));

const wideMap = {
  ...rules.map,
  blocks: 20,
  coreLots: 80,
  innerLots: 200,
};

function flagstaffRules(patch = {}) {
  const base = rules.cities.Flagstaff.landmarks;
  const landmarks = { ...base };
  for (const [key, extra] of Object.entries(patch)) {
    landmarks[key] = { ...base[key], ...extra };
  }
  return {
    ...rules,
    city: "Flagstaff",
    asOfDate: "2026-06-01",
    map: wideMap,
    cities: { ...rules.cities, Flagstaff: { ...rules.cities.Flagstaff, landmarks } },
  };
}

const flagstaff = flagstaffRules();

function onDay(i) {
  const month = Math.floor(i / 28) + 1;
  const day = (i % 28) + 1;
  return `2021-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function mileRuns(count, each = 10) {
  return Array.from({ length: count }, (_, i) => ({
    type: "Run",
    date: onDay(i),
    miles: each,
    seconds: each * 600,
    seq: i,
    stravaId: `m${i}`,
  }));
}

function withMiles(count, each, extraMiles) {
  return [
    ...mileRuns(count, each),
    {
      type: "Run",
      date: "2021-06-01",
      miles: extraMiles,
      seconds: extraMiles * 600,
      seq: 0,
      stravaId: `extra-${extraMiles}`,
    },
  ];
}

function keys(city) {
  return city.landmarks.map((l) => l.key);
}

function slot(at) {
  const period = rules.map.blockLots + 1;
  return [at[0] * period + 1 + at[2], at[1] * period + 1 + at[3]];
}

describe("Flagstaff Heritage Square and Walkup Skydome", () => {
  const squareAt = rules.cities.Flagstaff.landmarks.heritageSquare.at;
  const domeAt = rules.cities.Flagstaff.landmarks.walkupSkydome.at;

  it("unlocks Heritage Square at 250 lifetime miles and not at 249, on its own lot", () => {
    const almost = simulate(withMiles(24, 10, 9), flagstaff);
    const exact = simulate(mileRuns(25, 10), flagstaff);
    expect(almost.summary.totalRunMiles).toBe(249);
    expect(exact.summary.totalRunMiles).toBe(250);
    expect(keys(almost)).not.toContain("heritageSquare");
    expect(keys(exact).filter((key) => key === "heritageSquare")).toHaveLength(1);
    expect(keys(exact)).not.toContain("walkupSkydome");
    const [x, y] = slot(squareAt);
    const placed = exact.landmarks.find((l) => l.key === "heritageSquare");
    expect(placed.name).toBe("Heritage Square");
    expect(placed.run).toMatchObject({ miles: 10, date: onDay(24) });
    expect([placed.x, placed.y]).toEqual([x, y]);
    expect(exact.buildings.some((b) => b.x === x && b.y === y)).toBe(false);
    expect(almost.buildings.some((b) => b.x === x && b.y === y)).toBe(false);
  });

  it("unlocks the Skydome at 500 lifetime miles and not at 499, on its own lot", () => {
    const almost = simulate(withMiles(49, 10, 9), flagstaff);
    const exact = simulate(mileRuns(50, 10), flagstaff);
    expect(almost.summary.totalRunMiles).toBe(499);
    expect(exact.summary.totalRunMiles).toBe(500);
    expect(keys(almost)).not.toContain("walkupSkydome");
    expect(keys(almost)).toContain("heritageSquare");
    expect(keys(exact).filter((key) => key === "walkupSkydome")).toHaveLength(1);
    const [x, y] = slot(domeAt);
    const placed = exact.landmarks.find((l) => l.key === "walkupSkydome");
    expect(placed.name).toBe("Walkup Skydome");
    expect(placed.run).toMatchObject({ miles: 10, date: onDay(49) });
    expect([placed.x, placed.y]).toEqual([x, y]);
    expect(exact.buildings.some((b) => b.x === x && b.y === y)).toBe(false);
    expect(almost.buildings.some((b) => b.x === x && b.y === y)).toBe(false);
    const square = exact.landmarks.find((l) => l.key === "heritageSquare");
    expect([square.x, square.y]).not.toEqual([x, y]);
  });

  it("leaves the Weatherford slot at 250 miles, separate from the square", () => {
    const before = simulate(withMiles(24, 10, 9), flagstaff);
    const atHotel = simulate(mileRuns(25, 10), flagstaff);
    const atDome = simulate(mileRuns(50, 10), flagstaff);
    expect(before.buildings.filter((b) => b.type === "capitol")).toHaveLength(0);
    expect(atHotel.summary.totalRunMiles).toBe(250);
    expect(atHotel.buildings.filter((b) => b.type === "capitol")).toHaveLength(1);
    const capitol = atDome.buildings.find((b) => b.type === "capitol");
    const square = atDome.landmarks.find((l) => l.key === "heritageSquare");
    const dome = atDome.landmarks.find((l) => l.key === "walkupSkydome");
    expect([capitol.x, capitol.y]).not.toEqual([square.x, square.y]);
    expect([capitol.x, capitol.y]).not.toEqual([dome.x, dome.y]);
  });

  it("reads cumulativeRunMiles from the rules", () => {
    const moved = flagstaffRules({
      heritageSquare: { cumulativeRunMiles: 40 },
      walkupSkydome: { cumulativeRunMiles: 70 },
    });
    expect(keys(simulate(mileRuns(3, 10), moved))).not.toContain("heritageSquare");
    expect(keys(simulate(mileRuns(4, 10), moved)).filter((key) => key === "heritageSquare")).toHaveLength(1);
    expect(keys(simulate(mileRuns(6, 10), moved))).not.toContain("walkupSkydome");
    expect(keys(simulate(mileRuns(7, 10), moved)).filter((key) => key === "walkupSkydome")).toHaveLength(1);
  });

  it("does not give Flagstaff the Austin landmarks or the Skytree, and does not give them to Denver or Tokyo", () => {
    const city = simulate(demo, { ...rules, city: "Flagstaff" });
    expect(city.summary.totalRunMiles).toBe(704.95);
    expect(keys(city)).toContain("heritageSquare");
    expect(keys(city)).toContain("walkupSkydome");
    expect(keys(city)).not.toContain("lbjLibrary");
    expect(keys(city)).not.toContain("marthasGallery");
    expect(keys(city)).not.toContain("rockmansBakery");
    expect(keys(city)).not.toContain("tokyoSkytree");
    expect(city.buildings.filter((b) => b.type === "capitol")).toHaveLength(1);
    const denver = simulate(demo, rules);
    expect(keys(denver)).not.toContain("heritageSquare");
    expect(keys(denver)).not.toContain("walkupSkydome");
    const tokyo = simulate(demo, { ...rules, city: "Tokyo" });
    expect(keys(tokyo)).toContain("tokyoSkytree");
    expect(keys(tokyo)).not.toContain("heritageSquare");
    expect(keys(tokyo)).not.toContain("walkupSkydome");
  });
});
