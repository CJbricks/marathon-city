// Boston's two extra landmarks. Denver's replay is the control: the
// same log must come back without Boylston Street, without Fenway, and
// without Austin's library, gallery, or bakery. Tokyo and Flagstaff must
// not grow either Boston landmark. The Old State House is still the shared
// capitol slot at 250 miles. Boylston Street uses that same number and
// its own lot.
//
// The numbers under test are rules.cities.Boston.landmarks. A second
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

function bostonRules(patch = {}) {
  const base = rules.cities.Boston.landmarks;
  const landmarks = { ...base };
  for (const [key, extra] of Object.entries(patch)) {
    landmarks[key] = { ...base[key], ...extra };
  }
  return {
    ...rules,
    city: "Boston",
    asOfDate: "2026-06-01",
    map: wideMap,
    cities: { ...rules.cities, Boston: { ...rules.cities.Boston, landmarks } },
  };
}

const boston = bostonRules();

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

describe("Boston Boylston Street and Fenway Park", () => {
  const lineAt = rules.cities.Boston.landmarks.boylstonFinish.at;
  const parkAt = rules.cities.Boston.landmarks.fenwayPark.at;

  it("unlocks Boylston Street at 250 lifetime miles and not at 249, on its own lot", () => {
    const almost = simulate(withMiles(24, 10, 9), boston);
    const exact = simulate(mileRuns(25, 10), boston);
    expect(almost.summary.totalRunMiles).toBe(249);
    expect(exact.summary.totalRunMiles).toBe(250);
    expect(keys(almost)).not.toContain("boylstonFinish");
    expect(keys(exact).filter((key) => key === "boylstonFinish")).toHaveLength(1);
    expect(keys(exact)).not.toContain("fenwayPark");
    const [x, y] = slot(lineAt);
    const placed = exact.landmarks.find((l) => l.key === "boylstonFinish");
    expect(placed.name).toBe("Boylston Street");
    expect(placed.run).toMatchObject({ miles: 10, date: onDay(24) });
    expect([placed.x, placed.y]).toEqual([x, y]);
    expect(exact.buildings.some((b) => b.x === x && b.y === y)).toBe(false);
    expect(almost.buildings.some((b) => b.x === x && b.y === y)).toBe(false);
  });

  it("unlocks Fenway at 500 lifetime miles and not at 499, on its own lot", () => {
    const almost = simulate(withMiles(49, 10, 9), boston);
    const exact = simulate(mileRuns(50, 10), boston);
    expect(almost.summary.totalRunMiles).toBe(499);
    expect(exact.summary.totalRunMiles).toBe(500);
    expect(keys(almost)).not.toContain("fenwayPark");
    expect(keys(almost)).toContain("boylstonFinish");
    expect(keys(exact).filter((key) => key === "fenwayPark")).toHaveLength(1);
    const [x, y] = slot(parkAt);
    const placed = exact.landmarks.find((l) => l.key === "fenwayPark");
    expect(placed.name).toBe("Fenway Park");
    expect(placed.run).toMatchObject({ miles: 10, date: onDay(49) });
    expect([placed.x, placed.y]).toEqual([x, y]);
    expect(exact.buildings.some((b) => b.x === x && b.y === y)).toBe(false);
    expect(almost.buildings.some((b) => b.x === x && b.y === y)).toBe(false);
    const line = exact.landmarks.find((l) => l.key === "boylstonFinish");
    expect([line.x, line.y]).not.toEqual([x, y]);
  });

  it("leaves the Old State House slot at 250 miles, separate from the finish line", () => {
    const before = simulate(withMiles(24, 10, 9), boston);
    const atHouse = simulate(mileRuns(25, 10), boston);
    const atPark = simulate(mileRuns(50, 10), boston);
    expect(before.buildings.filter((b) => b.type === "capitol")).toHaveLength(0);
    expect(atHouse.summary.totalRunMiles).toBe(250);
    expect(atHouse.buildings.filter((b) => b.type === "capitol")).toHaveLength(1);
    const capitol = atPark.buildings.find((b) => b.type === "capitol");
    const line = atPark.landmarks.find((l) => l.key === "boylstonFinish");
    const park = atPark.landmarks.find((l) => l.key === "fenwayPark");
    expect([capitol.x, capitol.y]).not.toEqual([line.x, line.y]);
    expect([capitol.x, capitol.y]).not.toEqual([park.x, park.y]);
  });

  it("reads cumulativeRunMiles from the rules", () => {
    const moved = bostonRules({
      boylstonFinish: { cumulativeRunMiles: 40 },
      fenwayPark: { cumulativeRunMiles: 70 },
    });
    expect(keys(simulate(mileRuns(3, 10), moved))).not.toContain("boylstonFinish");
    expect(keys(simulate(mileRuns(4, 10), moved)).filter((key) => key === "boylstonFinish")).toHaveLength(1);
    expect(keys(simulate(mileRuns(6, 10), moved))).not.toContain("fenwayPark");
    expect(keys(simulate(mileRuns(7, 10), moved)).filter((key) => key === "fenwayPark")).toHaveLength(1);
  });

  it("does not give Boston the other cities' extras, and does not give Boston's extras away", () => {
    const city = simulate(demo, { ...rules, city: "Boston" });
    expect(city.summary.totalRunMiles).toBe(704.95);
    expect(keys(city)).toContain("boylstonFinish");
    expect(keys(city)).toContain("fenwayPark");
    expect(keys(city)).not.toContain("lbjLibrary");
    expect(keys(city)).not.toContain("marthasGallery");
    expect(keys(city)).not.toContain("rockmansBakery");
    expect(keys(city)).not.toContain("tokyoSkytree");
    expect(keys(city)).not.toContain("heritageSquare");
    expect(keys(city)).not.toContain("walkupSkydome");
    expect(city.buildings.filter((b) => b.type === "capitol")).toHaveLength(1);
    for (const name of ["Denver", "Austin", "Tokyo", "Flagstaff"]) {
      const other = simulate(demo, { ...rules, city: name });
      expect(keys(other)).not.toContain("boylstonFinish");
      expect(keys(other)).not.toContain("fenwayPark");
    }
  });
});
