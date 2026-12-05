// The cached city texture is keyed by sceneSignature. Cars, walkers, and
// the ultra transit lines move every frame, so they must not be part of
// that key. A new side quest does change the picture, so it must.
// The picture itself is the 2× scene: sidewalks lighter than asphalt,
// and the capitol's dome actually gold.

import { describe, expect, it } from "vitest";
import { lightingAtMinutes } from "../../lib/lighting";
import { HW, HH, SCENE_H, SCENE_W, project } from "./sceneLayout";
import { moverHidden } from "./moverOcclusion";
import { orientCity } from "./rotation";
import { bucketIndex, listProps, moverDepth, paintBackdropPixels, paintGroundPixels, paintPropPixels, paintScenePixels, propDepth, sceneSignature } from "./pixelScene";
import { PICKER_CITIES, resolveTheme, themeClass, themeFor, themeNames } from "./themes";

const base = {
  buildings: [{ id: 1, status: "complete", storiesBuilt: 2 }],
  landmarks: [{ key: "unionStation" }],
  parks: [{}],
  sideQuests: [{ name: "Coors Field" }],
};

describe("sceneSignature", () => {
  it("ignores vehicles, pedestrians, and transit", () => {
    const quiet = sceneSignature({ ...base, vehicles: [], pedestrians: { count: 0 }, transit: [] }, "day");
    const busy = sceneSignature(
      {
        ...base,
        vehicles: [{ type: "car" }, { type: "bus" }],
        pedestrians: { count: 200, seed: 5 },
        transit: [{ mode: "bus" }],
      },
      "day",
    );
    expect(quiet).toBe(busy);
  });

  it("changes when a side quest is earned", () => {
    const before = sceneSignature(base, "day");
    const after = sceneSignature(
      { ...base, sideQuests: [...base.sideQuests, { name: "Denver Zoo" }] },
      "day",
    );
    expect(before).not.toBe(after);
  });

  it("includes the theme, so a second city repaints", () => {
    expect(sceneSignature(base, "day", "Denver")).not.toBe(sceneSignature(base, "day", "Austin"));
  });
});

describe("2x scene", () => {
  it("doubles the old 640×500 picture and the lot step", () => {
    expect(SCENE_W).toBe(1280);
    expect(SCENE_H).toBe(1000);
    expect(HW).toBe(24);
    expect(HH).toBe(12);
    const origin = project(0, 0);
    const step = project(1, 0);
    expect(step[0] - origin[0]).toBe(24);
    expect(step[1] - origin[1]).toBe(12);
  });

  it("paints a sidewalk around the asphalt and a gold capitol dome", () => {
    const city = {
      map: { tiles: 8, period: 3 },
      buildings: [
        {
          id: 1,
          type: "capitol",
          x: 4,
          y: 4,
          status: "complete",
          targetStories: 13,
          storiesBuilt: 13,
          variant: 1,
        },
      ],
      landmarks: [],
      parks: [],
      sideQuests: [],
    };
    const data = paintScenePixels(city, lightingAtMinutes(12 * 60 + 30), { gridOnly: true, theme: "Denver" });
    const at = (u, v) => {
      const [x, y] = project(u, v);
      const i = (Math.round(y) * SCENE_W + Math.round(x)) * 4;
      return [data[i], data[i + 1], data[i + 2], data[i + 3]];
    };
    // The back corner of a road lot is sidewalk. The middle is asphalt.
    const edge = at(1.08, 0.08);
    const middle = at(1.5, 0.5);
    expect(edge[3]).toBe(255);
    expect(middle[3]).toBe(255);
    const lum = (p) => p[0] + p[1] + p[2];
    expect(lum(edge)).toBeGreaterThan(lum(middle) + 40);
    // Sky outside the diamond stays clear in the grid picture.
    expect(at(0, -1)[3]).toBe(0);

    let gold = 0;
    const [cx, cy] = project(4.5, 4.5, 40);
    for (let y = cy - 20; y <= cy + 4; y += 1) {
      for (let x = cx - 20; x <= cx + 20; x += 1) {
        if (x < 0 || y < 0 || x >= SCENE_W || y >= SCENE_H) continue;
        const i = (y * SCENE_W + x) * 4;
        if (data[i] > 180 && data[i + 1] > 120 && data[i + 2] < 90 && data[i + 3] === 255) gold += 1;
      }
    }
    expect(gold).toBeGreaterThan(30);
  });
});

describe("occlusion", () => {
  it("hides a mover that is behind a building's front corner", () => {
    // The building occupies the lot and faces the camera at its front
    // corner. A car on the street behind that corner sorts earlier.
    const front = propDepth(10, 10, 1);
    const behind = moverDepth(10.4, 9.2);
    const ahead = moverDepth(11.4, 11.2);
    expect(front).toBe(22);
    expect(bucketIndex(behind) + 0.5).toBeLessThan(front);
    expect(bucketIndex(ahead) + 0.5).toBeGreaterThan(front);
    expect(bucketIndex(ahead) + 0.5).toBeLessThan(front + 1);
  });

  it("cuts one building out without leaving the previous building's pixels", () => {
    const light = lightingAtMinutes(12 * 60 + 30);
    const capitol = listProps({
      buildings: [{ id: 1, type: "capitol", x: 4, y: 4, status: "complete", targetStories: 13, storiesBuilt: 13, variant: 1 }],
      landmarks: [],
      parks: [],
      sideQuests: [],
    })[0];
    const house = listProps({
      buildings: [{ id: 2, type: "rowhouse", x: 8, y: 2, status: "complete", targetStories: 2, storiesBuilt: 2, variant: 2 }],
      landmarks: [],
      parks: [],
      sideQuests: [],
    })[0];
    const dome = paintPropPixels(capitol, light, "Denver");
    const roof = paintPropPixels(house, light, "Denver");
    expect(dome.w * dome.h).toBeLessThan(SCENE_W * SCENE_H);
    let gold = 0;
    for (let i = 0; i < dome.data.length; i += 4) {
      if (dome.data[i] > 180 && dome.data[i + 1] > 120 && dome.data[i + 2] < 90) gold += 1;
    }
    expect(gold).toBeGreaterThan(30);
    let leaked = 0;
    for (let i = 0; i < roof.data.length; i += 4) {
      if (roof.data[i] > 180 && roof.data[i + 1] > 120 && roof.data[i + 2] < 90) leaked += 1;
    }
    expect(leaked).toBe(0);
    expect(roof.data.some((v, i) => i % 4 === 3 && v === 255)).toBe(true);
  });
});

describe("theme seam", () => {
  it("paints Denver, Austin, Tokyo, Flagstaff, and Boston, and falls back for a city that is not open", () => {
    expect(themeNames()).toEqual(["Denver", "Austin", "Tokyo", "Flagstaff", "Boston"]);
    expect(themeFor("Denver").id).toBe("Denver");
    expect(themeFor("Austin").id).toBe("Austin");
    expect(themeFor("Tokyo").id).toBe("Tokyo");
    expect(themeFor("Flagstaff").id).toBe("Flagstaff");
    expect(themeFor("Boston").id).toBe("Boston");
    expect(themeFor("Austin")).not.toBe(themeFor("Denver"));
    expect(themeFor("Tokyo")).not.toBe(themeFor("Denver"));
    expect(themeFor("Flagstaff")).not.toBe(themeFor("Denver"));
    expect(themeFor("Boston")).not.toBe(themeFor("Denver"));
    expect(themeFor("Boulder")).toBe(themeFor("Denver"));
    expect(themeFor("New York")).toBe(themeFor("Denver"));
    expect(themeFor("")).toBe(themeFor("Denver"));
    expect(typeof themeFor("Austin").drawBuilding).toBe("function");
    expect(typeof themeFor("Tokyo").drawBuilding).toBe("function");
    expect(typeof themeFor("Tokyo").drawHorizon).toBe("function");
    expect(typeof themeFor("Flagstaff").drawBuilding).toBe("function");
    expect(typeof themeFor("Flagstaff").drawHorizon).toBe("function");
    expect(typeof themeFor("Boston").drawBuilding).toBe("function");
    expect(typeof themeFor("Boston").drawHorizon).toBe("function");
    expect(themeFor("Boston").drawHorizon.length).toBe(3);
    expect(themeFor("Denver").drawHorizon).toBeUndefined();
    expect(themeFor("Denver").sidewalk.day).not.toBe(themeFor("Denver").road.day);
    expect(themeFor("Austin").sidewalk.day).not.toBe(themeFor("Denver").sidewalk.day);
    expect(themeFor("Tokyo").sidewalk.day).not.toBe(themeFor("Denver").sidewalk.day);
    expect(themeFor("Flagstaff").sidewalk.day).not.toBe(themeFor("Denver").sidewalk.day);
    expect(themeFor("Boston").sidewalk.day).not.toBe(themeFor("Denver").sidewalk.day);
    expect(themeFor("Austin").labels.unionStation).toBe("Congress Avenue Bridge");
    expect(themeFor("Austin").labels.courthouse).toBe("UT Tower");
    expect(themeFor("Austin").labels.cathedral).toBe("Saint Mary Cathedral");
    expect(themeFor("Austin").labels.lbjLibrary).toBe("LBJ Presidential Library");
    expect(themeFor("Austin").labels.marthasGallery).toBe("Martha's");
    expect(themeFor("Austin").labels.rockmansBakery).toBe("Rockman Coffee");
    expect(themeFor("Austin").labels["Big Blue Bear"]).toBe("Giga Texas");
    expect(themeFor("Tokyo").labels.unionStation).toBe("Tokyo Station Marunouchi Building");
    expect(themeFor("Tokyo").labels.courthouse).toBe("Tokyo Tower");
    expect(themeFor("Tokyo").labels.artMuseum).toBe("Meiji Jingu");
    expect(themeFor("Tokyo").labels.capitol).toBe("Imperial Palace Nijubashi Bridge");
    expect(themeFor("Tokyo").labels.cathedral).toBe("Senso-ji Kaminarimon");
    expect(themeFor("Tokyo").labels.tokyoSkytree).toBe("Tokyo Skytree");
    expect(themeFor("Tokyo").labels["Cherry Creek Trail"]).toBe("Shibuya Crossing");
    expect(themeFor("Tokyo").labels["Denver Zoo"]).toBe("Rainbow Bridge");
    expect(themeFor("Tokyo").labels["Denver Botanic Gardens"]).toBe("Komazawa Olympic Park");
    expect(themeFor("Tokyo").labels["Big Blue Bear"]).toBe("Tokyo Metropolitan Government Building");
    expect(themeFor("Tokyo").labels["Denver Athletic Club"]).toBe("Mori Tower");
    expect(themeFor("Tokyo").labels["Cheesman Park"]).toBe("Ueno Park");
    expect(themeFor("Tokyo").labels["Washington Park"]).toBe("Yoyogi Park");
    expect(themeFor("Tokyo").labels["City Park"]).toBe("Shinjuku Gyoen");
    expect(themeFor("Tokyo").labels["Coors Field"]).toBe("Tokyo Dome");
    expect(themeFor("Tokyo").labels["Ball Arena"]).toBe("Jingu Stadium");
    expect(themeFor("Tokyo").labels["Empower Field at Mile High"]).toBe("Japan National Stadium");
    expect(themeFor("Tokyo").labels["Confluence Park bridge"]).toBe("Takeshita Street");
    expect(themeFor("Tokyo").labels["16th Street Mall"]).toBe("Ginza");
    expect(themeFor("Tokyo").labels["Red Rocks Amphitheatre"]).toBe("Ameyoko");
    expect(themeFor("Flagstaff").labels.unionStation).toBe("Historic Flagstaff Depot");
    expect(themeFor("Flagstaff").labels.courthouse).toBe("Lowell Observatory");
    expect(themeFor("Flagstaff").labels.artMuseum).toBe("Riordan Mansion");
    expect(themeFor("Flagstaff").labels.capitol).toBe("Weatherford Hotel");
    expect(themeFor("Flagstaff").labels.cathedral).toBe("Hotel Monte Vista");
    expect(themeFor("Flagstaff").labels.heritageSquare).toBe("Heritage Square");
    expect(themeFor("Flagstaff").labels.walkupSkydome).toBe("Walkup Skydome");
    expect(themeFor("Flagstaff").labels["Cherry Creek Trail"]).toBe("Arizona Trail");
    expect(themeFor("Flagstaff").labels["Denver Zoo"]).toBe("Museum of Northern Arizona");
    expect(themeFor("Flagstaff").labels["Denver Botanic Gardens"]).toBe("The Arboretum at Flagstaff");
    expect(themeFor("Flagstaff").labels["Big Blue Bear"]).toBe("Babbitt Brothers Building");
    expect(themeFor("Flagstaff").labels["Denver Athletic Club"]).toBe("Orpheum Theater");
    expect(themeFor("Flagstaff").labels["Cheesman Park"]).toBe("Buffalo Park");
    expect(themeFor("Flagstaff").labels["Washington Park"]).toBe("Thorpe Park");
    expect(themeFor("Flagstaff").labels["City Park"]).toBe("Wheeler Park");
    expect(themeFor("Flagstaff").labels["Coors Field"]).toBe("Fort Tuthill");
    expect(themeFor("Flagstaff").labels["Ball Arena"]).toBe("Schultz Pass");
    expect(themeFor("Flagstaff").labels["Empower Field at Mile High"]).toBe("Elden Lookout Trail");
    expect(themeFor("Flagstaff").labels["Confluence Park bridge"]).toBe("Aspen Avenue");
    expect(themeFor("Flagstaff").labels["16th Street Mall"]).toBe("South Beaver Street");
    expect(themeFor("Flagstaff").labels["Red Rocks Amphitheatre"]).toBe("Walnut Canyon");
    expect(themeFor("Boston").labels.unionStation).toBe("Paul Revere House");
    expect(themeFor("Boston").labels.courthouse).toBe("Paul Revere Statue");
    expect(themeFor("Boston").labels.artMuseum).toBe("Faneuil Hall");
    expect(themeFor("Boston").labels.capitol).toBe("Old State House");
    expect(themeFor("Boston").labels.cathedral).toBe("Old South Meeting House");
    expect(themeFor("Boston").labels.boylstonFinish).toBe("Boylston Street");
    expect(themeFor("Boston").labels.fenwayPark).toBe("Fenway Park");
    expect(themeFor("Boston").labels["Cherry Creek Trail"]).toBe("Freedom Trail");
    expect(themeFor("Boston").labels["Denver Zoo"]).toBe("Arnold Arboretum");
    expect(themeFor("Boston").labels["Denver Botanic Gardens"]).toBe("Castle Island");
    expect(themeFor("Boston").labels["Big Blue Bear"]).toBe("Custom House Tower");
    expect(themeFor("Boston").labels["Denver Athletic Club"]).toBe("Trinity Church");
    expect(themeFor("Boston").labels["Cheesman Park"]).toBe("Boston Common");
    expect(themeFor("Boston").labels["Washington Park"]).toBe("Public Garden");
    expect(themeFor("Boston").labels["City Park"]).toBe("Charles River Esplanade");
    expect(themeFor("Boston").labels["Coors Field"]).toBe("Minuteman Bikeway");
    expect(themeFor("Boston").labels["Ball Arena"]).toBe("Harvard Bridge");
    expect(themeFor("Boston").labels["Empower Field at Mile High"]).toBe("Emerald Necklace");
    expect(themeFor("Boston").labels["Confluence Park bridge"]).toBe("Newbury Street");
    expect(themeFor("Boston").labels["16th Street Mall"]).toBe("Beacon Street");
    expect(themeFor("Boston").labels["Red Rocks Amphitheatre"]).toBe("Commonwealth Avenue");
    const denverWords = ["Union Station", "Cherry Creek Trail", "Cheesman Park", "Coors Field", "Big Blue Bear"];
    for (const value of Object.values(themeFor("Tokyo").labels)) {
      expect(denverWords).not.toContain(value);
    }
    for (const value of Object.values(themeFor("Flagstaff").labels)) {
      expect(denverWords).not.toContain(value);
    }
    for (const value of Object.values(themeFor("Boston").labels)) {
      expect(denverWords).not.toContain(value);
    }
  });

  it("treats a missing theme as Denver and refuses a city that is still soon", () => {
    expect(resolveTheme(undefined)).toBe("Denver");
    expect(resolveTheme("")).toBe("Denver");
    expect(resolveTheme("austin")).toBe("Austin");
    expect(resolveTheme("tokyo")).toBe("Tokyo");
    expect(resolveTheme("flagstaff")).toBe("Flagstaff");
    expect(resolveTheme("boston")).toBe("Boston");
    expect(resolveTheme("Denver")).toBe("Denver");
    expect(resolveTheme("Boulder")).toBeNull();
    expect(resolveTheme("New York")).toBeNull();
    expect(themeClass("Denver")).toBe("");
    expect(themeClass(undefined)).toBe("");
    expect(themeClass("Austin")).toBe("theme-austin");
    expect(themeClass("Tokyo")).toBe("theme-tokyo");
    expect(themeClass("Flagstaff")).toBe("theme-flagstaff");
    expect(themeClass("Boston")).toBe("theme-boston");
    expect(PICKER_CITIES).toEqual(["AUSTIN", "DENVER", "FLAGSTAFF", "BOSTON", "TOKYO"]);
    expect(PICKER_CITIES).not.toContain("BOULDER");
    expect(PICKER_CITIES).not.toContain("NEW YORK");
  });

  it("keeps Denver's midday sky and paints Austin warmer, on dry ground", () => {
    const light = lightingAtMinutes(12 * 60 + 30);
    const denver = paintScenePixels(
      { map: { tiles: 8, period: 3 }, buildings: [], landmarks: [], parks: [], sideQuests: [] },
      light,
      { theme: "Denver" },
    );
    const austin = paintBackdropPixels(light, "Austin");
    const denverSky = paintBackdropPixels(light, "Denver");
    const at = (data, x, y) => {
      const i = (y * SCENE_W + x) * 4;
      return [data[i], data[i + 1], data[i + 2]];
    };
    // The top row is the keyframe color, before the gradient starts.
    // A tint applied to Denver would move this pixel.
    expect(at(denverSky, 10, 0)).toEqual([0x5b, 0x8f, 0xd6]);
    // Austin's top is a warm light blue. The row near the hills is gold,
    // so the sky is a gradient and not one gray.
    expect(at(austin, 10, 0)).toEqual([0x8e, 0xc8, 0xee]);
    const low = at(austin, 10, 200);
    expect(low[0]).toBeGreaterThan(low[2]);
    // The field under the hills is grass, including the row that used
    // to be the lake ribbon. A teal pixel here is the ribbon coming back.
    const under = at(austin, 640, 900);
    const grass = at(austin, 640, 980);
    const side = at(austin, 1200, 700);
    expect(under[0]).toBeGreaterThan(under[2]);
    expect(grass[0]).toBeGreaterThan(grass[2]);
    expect(side[0]).toBeGreaterThan(side[2]);
    const shoreCity = {
      map: { tiles: 22, period: 3 },
      buildings: [],
      landmarks: [],
      parks: [],
      sideQuests: [],
    };
    // Teal is what the ribbon was. The ground picture is streets and the
    // lip. A turn used to move that teal onto a different edge. Every
    // quarter should now have none of it, including the old front pixel
    // under the tip and the old left-edge pixel.
    const teal = (r, g, b) => b > r + 15 && g > 80 && b > 80 && Math.abs(g - b) < 40;
    const countTeal = (data) => {
      let n = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] === 0) continue;
        if (teal(data[i], data[i + 1], data[i + 2])) n += 1;
      }
      return n;
    };
    for (const quarter of [0, 1, 2, 3]) {
      const shown = quarter ? orientCity(shoreCity, quarter) : shoreCity;
      const ground = paintGroundPixels(shown, light, { theme: "Austin" });
      expect(countTeal(ground)).toBe(0);
    }
    const sand = at(denverSky, 640, 980);
    expect(sand[0]).toBeGreaterThan(sand[2]);
    expect(denver[3]).toBe(255);
  });
});

describe("Austin landmarks", () => {
  const light = lightingAtMinutes(12 * 60 + 30);
  const capitol = listProps({
    buildings: [{ id: 1, type: "capitol", x: 4, y: 4, status: "complete", targetStories: 13, storiesBuilt: 13, variant: 1 }],
    landmarks: [],
    parks: [],
    sideQuests: [],
  })[0];

  function count(data, pred) {
    let n = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue;
      if (pred(data[i], data[i + 1], data[i + 2])) n += 1;
    }
    return n;
  }

  const gold = (r, g, b) => r > 180 && g > 120 && b < 90;
  const pink = (r, g, b) => r > 160 && r > g + 20 && g > b && b > 90;

  it("draws the capitol in pink granite instead of Denver gold", () => {
    const austin = paintPropPixels(capitol, light, "Austin");
    const denver = paintPropPixels(capitol, light, "Denver");
    expect(count(denver.data, gold)).toBeGreaterThan(30);
    expect(count(austin.data, gold)).toBeLessThan(10);
    expect(count(austin.data, pink)).toBeGreaterThan(40);
  });

  it("lights the UT Tower crown more at night than at noon", () => {
    const tower = listProps({
      buildings: [],
      landmarks: [{ key: "courthouse", x: 4, y: 4 }],
      parks: [],
      sideQuests: [],
    })[0];
    const day = paintPropPixels(tower, light, "Austin");
    const night = paintPropPixels(tower, lightingAtMinutes(22 * 60), "Austin");
    const orange = (r, g, b) => r > 180 && g > 50 && g < 160 && b < 80;
    const cream = (r, g, b) => r > 230 && g > 210 && b > 180;
    expect(count(night.data, orange)).toBeGreaterThan(count(day.data, orange));
    expect(count(night.data, orange)).toBeGreaterThan(20);
    expect(count(day.data, cream)).toBeGreaterThan(80);
  });

  function extra(key) {
    return listProps({
      buildings: [],
      landmarks: [{ key, x: 16, y: 13 }],
      parks: [],
      sideQuests: [],
    })[0];
  }

  it("draws the library, the gallery, and the bakery, and Denver draws none of them", () => {
    const travertine = (r, g, b) => r > 170 && g > 140 && b > 100 && r > b + 20;
    const recess = (r, g, b) => r > 70 && r < 140 && g > 50 && g < 110 && b < 80;
    const orange = (r, g, b) => r > 150 && g < 120 && b < 50;
    const cream = (r, g, b) => r > 210 && g > 190 && b > 160;
    const loaf = (r, g, b) => r > 180 && g > 130 && g < 220 && b > 40 && b < 140 && r > b;
    for (const key of ["lbjLibrary", "marthasGallery", "rockmansBakery"]) {
      expect(paintPropPixels(extra(key), light, "Denver")).toBeNull();
    }
    const library = paintPropPixels(extra("lbjLibrary"), light, "Austin");
    const gallery = paintPropPixels(extra("marthasGallery"), light, "Austin");
    const bakery = paintPropPixels(extra("rockmansBakery"), light, "Austin");
    expect(count(library.data, travertine)).toBeGreaterThan(80);
    expect(count(library.data, recess)).toBeGreaterThan(20);
    expect(count(gallery.data, orange)).toBeGreaterThan(15);
    expect(count(gallery.data, cream)).toBeGreaterThan(20);
    expect(count(bakery.data, orange)).toBeGreaterThan(10);
    expect(count(bakery.data, loaf)).toBeGreaterThan(15);
  });

  // The lake teal. Grass fails this on purpose: green is brighter than blue.
  const teal = (r, g, b) => b > r + 15 && g > 80 && b > 80 && Math.abs(g - b) < 40;
  const green = (r, g, b) => g > r + 10 && g > b + 10 && g > 70;

  function shape(kind, name) {
    const city = { buildings: [], landmarks: [], parks: [], sideQuests: [] };
    if (kind === "landmark") city.landmarks.push({ key: name, x: 8, y: 8 });
    if (kind === "park") city.parks.push({ name, x: 8, y: 8 });
    if (kind === "quest") city.sideQuests.push({ name, x: 8, y: 8 });
    return listProps(city)[0];
  }

  it("draws the bridge, the trail, the shores, and the arches on land", () => {
    const bridge = paintPropPixels(shape("landmark", "unionStation"), light, "Austin");
    const trail = paintPropPixels(shape("park", "Washington Park"), light, "Austin");
    const shores = paintPropPixels(shape("park", "City Park"), light, "Austin");
    const springs = paintPropPixels(shape("quest", "Cherry Creek Trail"), light, "Austin");
    const arch = paintPropPixels(shape("quest", "Denver Botanic Gardens"), light, "Austin");
    const deck = (r, g, b) => r > 180 && g > 170 && b > 150;
    const stone = (r, g, b) => r > 180 && g > 160 && b > 140 && r >= g - 10;
    for (const picture of [bridge, trail, shores, springs, arch]) {
      expect(picture).toBeTruthy();
      expect(count(picture.data, teal)).toBe(0);
    }
    // The deck is still there, and so is the lawn under the trail and
    // the shell at Auditorium Shores. Removing the water must not
    // delete the landmark.
    expect(count(bridge.data, deck)).toBeGreaterThan(20);
    expect(count(trail.data, green)).toBeGreaterThan(40);
    expect(count(shores.data, stone)).toBeGreaterThan(10);
    expect(count(springs.data, green)).toBeGreaterThan(40);
    expect(count(arch.data, deck)).toBeGreaterThan(20);
  });
});

describe("Tokyo landmarks", () => {
  const light = lightingAtMinutes(12 * 60 + 30);

  function count(data, pred) {
    let n = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue;
      if (pred(data[i], data[i + 1], data[i + 2])) n += 1;
    }
    return n;
  }

  const gold = (r, g, b) => r > 180 && g > 120 && b < 90;
  const red = (r, g, b) => r > 160 && g < 100 && b < 90;
  const white = (r, g, b) => r > 230 && g > 230 && b > 230;

  function shape(kind, name) {
    const city = { buildings: [], landmarks: [], parks: [], sideQuests: [] };
    if (kind === "landmark") city.landmarks.push({ key: name, x: 8, y: 8 });
    if (kind === "park") city.parks.push({ name, x: 8, y: 8 });
    if (kind === "quest") city.sideQuests.push({ name, x: 8, y: 8 });
    if (kind === "building") {
      city.buildings.push({
        id: 1,
        type: name,
        x: 4,
        y: 4,
        status: "complete",
        targetStories: name === "capitol" ? 13 : 8,
        storiesBuilt: name === "capitol" ? 13 : 8,
        variant: 1,
      });
    }
    return listProps(city)[0];
  }

  it("draws the palace in stone and red, not Denver gold", () => {
    const palace = paintPropPixels(shape("building", "capitol"), light, "Tokyo");
    const denver = paintPropPixels(shape("building", "capitol"), light, "Denver");
    expect(count(denver.data, gold)).toBeGreaterThan(30);
    expect(count(palace.data, gold)).toBeLessThan(10);
    expect(count(palace.data, red)).toBeGreaterThan(20);
  });

  it("draws Tokyo Tower in red and white, and the Skytree as a silver needle Denver does not have", () => {
    const tower = paintPropPixels(shape("landmark", "courthouse"), light, "Tokyo");
    const skytree = paintPropPixels(shape("landmark", "tokyoSkytree"), light, "Tokyo");
    expect(paintPropPixels(shape("landmark", "tokyoSkytree"), light, "Denver")).toBeNull();
    expect(count(tower.data, red)).toBeGreaterThan(40);
    expect(count(tower.data, white)).toBeGreaterThan(20);
    expect(count(skytree.data, white)).toBeGreaterThan(30);
    expect(count(skytree.data, red)).toBeLessThan(count(tower.data, red));
    expect(skytree.h).toBeGreaterThan(tower.h * 0.8);
  });

  it("draws the torii, the lantern gate, and the station without a gold dome", () => {
    const torii = paintPropPixels(shape("landmark", "artMuseum"), light, "Tokyo");
    const gate = paintPropPixels(shape("landmark", "cathedral"), light, "Tokyo");
    const station = paintPropPixels(shape("landmark", "unionStation"), light, "Tokyo");
    expect(count(torii.data, red)).toBeGreaterThan(20);
    expect(count(gate.data, red)).toBeGreaterThan(20);
    expect(count(station.data, red)).toBeGreaterThan(40);
    expect(count(station.data, gold)).toBeLessThan(10);
  });

  it("keeps the bridge, the crossing, and the parks on dry ground", () => {
    const teal = (r, g, b) => b > r + 15 && g > 80 && b > 80 && Math.abs(g - b) < 40;
    const names = [
      ["quest", "Denver Zoo"],
      ["quest", "Cherry Creek Trail"],
      ["park", "Cheesman Park"],
      ["park", "Washington Park"],
      ["park", "City Park"],
    ];
    for (const [kind, name] of names) {
      const picture = paintPropPixels(shape(kind, name), light, "Tokyo");
      expect(picture).toBeTruthy();
      expect(count(picture.data, teal)).toBe(0);
    }
  });

  it("paints a faded skyline and a plain red disc, not a snow cone", () => {
    const tokyo = paintBackdropPixels(light, "Tokyo");
    const denver = paintBackdropPixels(light, "Denver");
    const austin = paintBackdropPixels(light, "Austin");
    const at = (data, x, y) => {
      const i = (y * SCENE_W + x) * 4;
      return [data[i], data[i + 1], data[i + 2]];
    };
    expect(at(tokyo, 10, 0)).toEqual([0x7e, 0xb0, 0xdc]);
    expect(at(denver, 10, 0)).toEqual([0x5b, 0x8f, 0xd6]);
    expect(at(austin, 10, 0)).toEqual([0x8e, 0xc8, 0xee]);
    // The disc is a circle. A ray would paint this same red outside it.
    expect(at(tokyo, 168, 78)).toEqual([0xd9, 0x3a, 0x33]);
    expect(at(tokyo, 168 + 16, 78)).not.toEqual([0xd9, 0x3a, 0x33]);
    expect(at(tokyo, 168, 78 + 16)).not.toEqual([0xd9, 0x3a, 0x33]);
    const snowCols = (data) => {
      const cols = [];
      for (let x = 0; x < SCENE_W; x += 1) {
        let n = 0;
        for (let y = 180; y < 330; y += 1) {
          const i = (y * SCENE_W + x) * 4;
          if (data[i] > 250 && data[i + 1] > 250 && data[i + 2] > 250) n += 1;
        }
        if (n > 6) cols.push(x);
      }
      return cols;
    };
    const tokyoSnow = snowCols(tokyo);
    const range = snowCols(denver);
    const austinSnow = snowCols(austin);
    expect(tokyoSnow).toEqual([]);
    expect(austinSnow).toEqual([]);
    expect(range[range.length - 1] - range[0]).toBeGreaterThan(400);
    expect(themeFor("Denver").drawHorizon).toBeUndefined();
    expect(themeFor("Austin").drawHorizon).toBeUndefined();
    const water = (r, g, b) => b > r + 25 && b > 90 && g > 70;
    let wet = 0;
    for (let y = 700; y < SCENE_H; y += 1) {
      const i = (y * SCENE_W + 640) * 4;
      if (water(tokyo[i], tokyo[i + 1], tokyo[i + 2])) wet += 1;
    }
    expect(wet).toBe(0);
  });

  it("mirrors ordinary buildings on a quarter turn and leaves landmarks upright", () => {
    const city = {
      viewQuarter: 1,
      buildings: [{ id: 1, type: "rowhouse", x: 4, y: 4, status: "complete", targetStories: 3, storiesBuilt: 3, variant: 0 }],
      landmarks: [
        { key: "tokyoSkytree", x: 5, y: 5 },
        { key: "courthouse", x: 6, y: 6 },
      ],
      parks: [{ name: "Cheesman Park", x: 7, y: 7 }],
      sideQuests: [{ name: "Coors Field", x: 8, y: 8 }],
    };
    const turned = listProps(city);
    expect(turned.find((prop) => prop.id.startsWith("b:")).mirror).toBe(true);
    expect(turned.filter((prop) => !prop.id.startsWith("b:")).every((prop) => prop.mirror === false)).toBe(true);
    const straight = listProps({ ...city, viewQuarter: 0 });
    expect(straight.find((prop) => prop.id.startsWith("b:")).mirror).toBe(false);
    const half = listProps({ ...city, viewQuarter: 2 });
    expect(half.find((prop) => prop.id.startsWith("b:")).mirror).toBe(false);
  });
});

describe("Flagstaff landmarks", () => {
  const light = lightingAtMinutes(12 * 60 + 30);

  function count(data, pred) {
    let n = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue;
      if (pred(data[i], data[i + 1], data[i + 2])) n += 1;
    }
    return n;
  }

  const gold = (r, g, b) => r > 180 && g > 120 && b < 90;
  const brick = (r, g, b) => r > 110 && r > g + 25 && r > b + 25;
  const white = (r, g, b) => r > 220 && g > 220 && b > 200;
  const amber = (r, g, b) => r > 220 && g > 130 && g < 210 && b < 90;
  const wood = (r, g, b) => r > 120 && g > 70 && b < 130 && r > b + 15 && g < 190;
  const green = (r, g, b) => g > r + 8 && g > b && g > 50;
  const glass = (r, g, b) => b > r + 10 && b > 70;

  function shape(kind, name, stories) {
    const city = { buildings: [], landmarks: [], parks: [], sideQuests: [] };
    if (kind === "landmark") city.landmarks.push({ key: name, x: 8, y: 8 });
    if (kind === "park") city.parks.push({ name, x: 8, y: 8 });
    if (kind === "building") {
      city.buildings.push({
        id: 1,
        type: name,
        x: 4,
        y: 4,
        status: "complete",
        targetStories: stories,
        storiesBuilt: stories,
        variant: 1,
      });
    }
    return listProps(city)[0];
  }

  it("draws the Weatherford in sandstone, not Denver gold", () => {
    const hotel = paintPropPixels(shape("building", "capitol", 13), light, "Flagstaff");
    const denver = paintPropPixels(shape("building", "capitol", 13), light, "Denver");
    expect(count(denver.data, gold)).toBeGreaterThan(30);
    expect(count(hotel.data, gold)).toBeLessThan(10);
    expect(count(hotel.data, brick)).toBeGreaterThan(40);
  });

  it("draws Lowell's white dome, and the wooden Skydome Denver does not have", () => {
    const lowell = paintPropPixels(shape("landmark", "courthouse"), light, "Flagstaff");
    const dome = paintPropPixels(shape("landmark", "walkupSkydome"), light, "Flagstaff");
    expect(paintPropPixels(shape("landmark", "walkupSkydome"), light, "Denver")).toBeNull();
    expect(paintPropPixels(shape("landmark", "heritageSquare"), light, "Denver")).toBeNull();
    expect(count(lowell.data, white)).toBeGreaterThan(30);
    expect(count(dome.data, white)).toBeLessThan(10);
    expect(count(dome.data, wood)).toBeGreaterThan(30);
  });

  it("draws the depot, the mansion, the blade, and a plain finish arch", () => {
    const depot = paintPropPixels(shape("landmark", "unionStation"), light, "Flagstaff");
    const mansion = paintPropPixels(shape("landmark", "artMuseum"), light, "Flagstaff");
    const blade = paintPropPixels(shape("landmark", "cathedral"), light, "Flagstaff");
    const arch = paintPropPixels(shape("landmark", "heritageSquare"), light, "Flagstaff");
    expect(count(depot.data, brick)).toBeGreaterThan(20);
    expect(count(mansion.data, wood)).toBeGreaterThan(20);
    expect(count(blade.data, amber)).toBeGreaterThan(20);
    expect(count(arch.data, brick)).toBeGreaterThan(15);
    expect(count(depot.data, gold)).toBeLessThan(10);
  });

  it("draws cabins, motels, sandstone blocks, and timber lodges", () => {
    const cabin = paintPropPixels(shape("building", "rowhouse", 3), light, "Flagstaff");
    const motel = paintPropPixels(shape("building", "mixeduse", 5), light, "Flagstaff");
    const block = paintPropPixels(shape("building", "office", 10), light, "Flagstaff");
    const lodge = paintPropPixels(shape("building", "skyscraper", 24), light, "Flagstaff");
    expect(count(cabin.data, green)).toBeGreaterThan(8);
    expect(count(cabin.data, wood)).toBeGreaterThan(15);
    expect(count(motel.data, amber)).toBeGreaterThan(12);
    expect(count(block.data, brick)).toBeGreaterThan(40);
    expect(count(block.data, glass)).toBeLessThan(8);
    expect(count(lodge.data, glass)).toBeLessThan(12);
    expect(count(lodge.data, wood) + count(lodge.data, brick)).toBeGreaterThan(30);
  });

  it("keeps Buffalo Park, Thorpe Park, and Wheeler Park on dry ground", () => {
    const teal = (r, g, b) => b > r + 15 && g > 80 && b > 80 && Math.abs(g - b) < 40;
    const names = ["Cheesman Park", "Washington Park", "City Park"];
    for (const name of names) {
      const picture = paintPropPixels(shape("park", name), light, "Flagstaff");
      expect(picture).toBeTruthy();
      expect(count(picture.data, teal)).toBe(0);
      expect(count(picture.data, green)).toBeGreaterThan(12);
    }
  });

  it("mirrors ordinary buildings on a quarter turn and leaves landmarks upright", () => {
    const city = {
      viewQuarter: 1,
      buildings: [{ id: 1, type: "rowhouse", x: 4, y: 4, status: "complete", targetStories: 3, storiesBuilt: 3, variant: 0 }],
      landmarks: [
        { key: "walkupSkydome", x: 5, y: 5 },
        { key: "courthouse", x: 6, y: 6 },
      ],
      parks: [{ name: "Cheesman Park", x: 7, y: 7 }],
      sideQuests: [{ name: "Coors Field", x: 8, y: 8 }],
    };
    const turned = listProps(city);
    expect(turned.find((prop) => prop.id.startsWith("b:")).mirror).toBe(true);
    expect(turned.filter((prop) => !prop.id.startsWith("b:")).every((prop) => prop.mirror === false)).toBe(true);
    const straight = listProps({ ...city, viewQuarter: 0 });
    expect(straight.find((prop) => prop.id.startsWith("b:")).mirror).toBe(false);
  });
});

describe("Boston landmarks", () => {
  const light = lightingAtMinutes(12 * 60 + 30);
  const night = lightingAtMinutes(22 * 60);

  function count(data, pred) {
    let n = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue;
      if (pred(data[i], data[i + 1], data[i + 2])) n += 1;
    }
    return n;
  }

  const gold = (r, g, b) => r > 180 && g > 120 && b < 90;
  const brick = (r, g, b) => r > 110 && r > g + 25 && r > b + 25;
  const white = (r, g, b) => r > 210 && g > 200 && b > 170;
  const wood = (r, g, b) => r > 120 && g > 70 && b < 130 && r > b + 15 && g < 190;
  const green = (r, g, b) => g > r + 8 && g > b && g > 50;
  const glass = (r, g, b) => b > r + 10 && b > 70;
  const navy = (r, g, b) => r < 60 && g < 70 && b < 100 && b > r;
  const teal = (r, g, b) => b > r + 15 && g > 80 && b > 80 && Math.abs(g - b) < 40;
  const glow = (r, g, b) => r > 230 && g > 160 && g < 220 && b > 90 && b < 160;
  const dark = (r, g, b) => r < 40 && g < 50 && b < 40;

  function shape(kind, name, stories) {
    const city = { buildings: [], landmarks: [], parks: [], sideQuests: [] };
    if (kind === "landmark") city.landmarks.push({ key: name, x: 8, y: 8 });
    if (kind === "park") city.parks.push({ name, x: 8, y: 8 });
    if (kind === "building") {
      city.buildings.push({
        id: 1,
        type: name,
        x: 4,
        y: 4,
        status: "complete",
        targetStories: stories,
        storiesBuilt: stories,
        variant: 1,
      });
    }
    return listProps(city)[0];
  }

  it("draws the Old State House in brick and ivory, not Denver gold", () => {
    const house = paintPropPixels(shape("building", "capitol", 13), light, "Boston");
    const denver = paintPropPixels(shape("building", "capitol", 13), light, "Denver");
    expect(count(denver.data, gold)).toBeGreaterThan(30);
    expect(count(house.data, gold)).toBeLessThan(10);
    expect(count(house.data, brick)).toBeGreaterThan(40);
    expect(count(house.data, white)).toBeGreaterThan(20);
  });

  it("draws the steeple, the hall, the meeting house, the finish line, and Fenway", () => {
    const statue = paintPropPixels(shape("landmark", "courthouse"), light, "Boston");
    const statueNight = paintPropPixels(shape("landmark", "courthouse"), night, "Boston");
    const hall = paintPropPixels(shape("landmark", "artMuseum"), light, "Boston");
    const meeting = paintPropPixels(shape("landmark", "cathedral"), light, "Boston");
    const line = paintPropPixels(shape("landmark", "boylstonFinish"), light, "Boston");
    const park = paintPropPixels(shape("landmark", "fenwayPark"), light, "Boston");
    expect(paintPropPixels(shape("landmark", "boylstonFinish"), light, "Denver")).toBeNull();
    expect(paintPropPixels(shape("landmark", "fenwayPark"), light, "Denver")).toBeNull();
    expect(count(statue.data, white)).toBeGreaterThan(20);
    expect(count(statue.data, glow)).toBe(0);
    expect(count(statueNight.data, glow)).toBeGreaterThan(4);
    expect(count(hall.data, brick)).toBeGreaterThan(20);
    expect(count(hall.data, white)).toBeGreaterThan(15);
    expect(count(meeting.data, white)).toBeGreaterThan(20);
    expect(count(line.data, white)).toBeGreaterThan(10);
    expect(count(line.data, gold)).toBeLessThan(5);
    expect(count(park.data, green)).toBeGreaterThan(30);
    expect(count(park.data, dark)).toBeGreaterThan(15);
    expect(count(park.data, glass)).toBeLessThan(8);
  });

  it("draws clapboard houses, brick rows, stone blocks, and cupola blocks", () => {
    const house = paintPropPixels(shape("building", "rowhouse", 3), light, "Boston");
    const row = paintPropPixels(shape("building", "mixeduse", 5), light, "Boston");
    const block = paintPropPixels(shape("building", "office", 10), light, "Boston");
    const civic = paintPropPixels(shape("building", "skyscraper", 24), light, "Boston");
    expect(count(house.data, wood)).toBeGreaterThan(15);
    expect(count(row.data, brick)).toBeGreaterThan(40);
    expect(count(row.data, navy)).toBeGreaterThan(8);
    expect(count(block.data, glass)).toBeLessThan(8);
    expect(count(block.data, brick) + count(block.data, white)).toBeGreaterThan(20);
    expect(count(block.data, navy)).toBeLessThan(count(block.data, brick) + count(block.data, white));
    const shaft = paintPropPixels(shape("building", "skyscraper", 24), light, "Denver");
    expect(count(civic.data, glass)).toBeLessThan(12);
    expect(count(civic.data, gold)).toBeLessThan(10);
    expect(count(civic.data, white)).toBeGreaterThan(15);
    expect(count(civic.data, brick)).toBeGreaterThan(20);
    expect(civic.h).toBeLessThan(shaft.h * 0.7);
    expect(civic.w / civic.h).toBeGreaterThan(0.5);
  });

  it("keeps the Common dry and puts water only inside the Garden and the Esplanade", () => {
    const common = paintPropPixels(shape("park", "Cheesman Park"), light, "Boston");
    const garden = paintPropPixels(shape("park", "Washington Park"), light, "Boston");
    const esplanade = paintPropPixels(shape("park", "City Park"), light, "Boston");
    expect(count(common.data, teal)).toBe(0);
    expect(count(common.data, green)).toBeGreaterThan(12);
    expect(count(garden.data, teal)).toBeGreaterThan(8);
    expect(count(esplanade.data, teal)).toBeGreaterThan(8);
  });

  it("mirrors ordinary buildings on a quarter turn and leaves landmarks upright", () => {
    const city = {
      viewQuarter: 1,
      buildings: [{ id: 1, type: "rowhouse", x: 4, y: 4, status: "complete", targetStories: 3, storiesBuilt: 3, variant: 0 }],
      landmarks: [
        { key: "fenwayPark", x: 5, y: 5 },
        { key: "courthouse", x: 6, y: 6 },
      ],
      parks: [{ name: "Cheesman Park", x: 7, y: 7 }],
      sideQuests: [{ name: "Coors Field", x: 8, y: 8 }],
    };
    const turned = listProps(city);
    expect(turned.find((prop) => prop.id.startsWith("b:")).mirror).toBe(true);
    expect(turned.filter((prop) => !prop.id.startsWith("b:")).every((prop) => prop.mirror === false)).toBe(true);
    const straight = listProps({ ...city, viewQuarter: 0 });
    expect(straight.find((prop) => prop.id.startsWith("b:")).mirror).toBe(false);
  });
});

describe("mover occlusion", () => {
  const light = lightingAtMinutes(12 * 60 + 30);

  it("gives each Austin landmark the depth of its own lot front", () => {
    const props = listProps({
      buildings: [],
      landmarks: [
        { key: "lbjLibrary", x: 16, y: 11 },
        { key: "marthasGallery", x: 16, y: 13 },
        { key: "rockmansBakery", x: 17, y: 14 },
      ],
      parks: [],
      sideQuests: [],
    });
    expect(props.map((prop) => prop.depth)).toEqual([propDepth(16, 11, 1), propDepth(16, 13, 1), propDepth(17, 14, 1)]);
  });

  function boxFor(prop, theme) {
    const crop = paintPropPixels(prop, light, theme);
    return { depth: prop.depth, x: crop.x, y: crop.y, w: crop.w, h: crop.h };
  }

  function landmark(key, x, y) {
    return listProps({
      buildings: [],
      landmarks: [{ key, x, y }],
      parks: [],
      sideQuests: [],
    })[0];
  }

  const capitol = listProps({
    buildings: [{ id: 1, type: "capitol", x: 13, y: 13, status: "complete", targetStories: 13, storiesBuilt: 13, variant: 1 }],
    landmarks: [],
    parks: [],
    sideQuests: [],
  })[0];

  const tower = listProps({
    buildings: [{ id: 2, type: "skyscraper", x: 8, y: 8, status: "complete", targetStories: 24, storiesBuilt: 24, variant: 1 }],
    landmarks: [],
    parks: [],
    sideQuests: [],
  })[0];

  // Every tall silhouette, both cities. A walker behind the front of the
  // lot and touching the sprite is hidden. A walker in front of it is not.
  const cases = [
    ["Austin", landmark("courthouse", 13, 14)],
    ["Austin", landmark("unionStation", 14, 14)],
    ["Austin", landmark("artMuseum", 14, 13)],
    ["Austin", landmark("cathedral", 14, 8)],
    ["Austin", landmark("lbjLibrary", 16, 11)],
    ["Austin", landmark("marthasGallery", 16, 13)],
    ["Austin", landmark("rockmansBakery", 17, 14)],
    ["Austin", capitol],
    ["Austin", tower],
    ["Denver", landmark("courthouse", 13, 14)],
    ["Denver", landmark("unionStation", 14, 14)],
    ["Denver", landmark("artMuseum", 14, 13)],
    ["Denver", landmark("cathedral", 14, 8)],
    ["Denver", capitol],
    ["Denver", tower],
    ["Tokyo", landmark("courthouse", 13, 14)],
    ["Tokyo", landmark("unionStation", 14, 14)],
    ["Tokyo", landmark("artMuseum", 14, 13)],
    ["Tokyo", landmark("cathedral", 14, 8)],
    ["Tokyo", landmark("tokyoSkytree", 16, 11)],
    ["Tokyo", capitol],
    ["Tokyo", tower],
    ["Flagstaff", landmark("courthouse", 13, 14)],
    ["Flagstaff", landmark("unionStation", 14, 14)],
    ["Flagstaff", landmark("artMuseum", 14, 13)],
    ["Flagstaff", landmark("cathedral", 14, 8)],
    ["Flagstaff", landmark("heritageSquare", 16, 11)],
    ["Flagstaff", landmark("walkupSkydome", 17, 12)],
    ["Flagstaff", capitol],
    ["Flagstaff", tower],
    ["Boston", landmark("courthouse", 13, 14)],
    ["Boston", landmark("unionStation", 14, 14)],
    ["Boston", landmark("artMuseum", 14, 13)],
    ["Boston", landmark("cathedral", 14, 8)],
    ["Boston", landmark("boylstonFinish", 16, 11)],
    ["Boston", landmark("fenwayPark", 17, 12)],
    ["Boston", capitol],
    ["Boston", tower],
  ];

  it.each(cases)("hides a walker behind the %s sprite and keeps one in front", (theme, prop) => {
    const box = boxFor(prop, theme);
    const onTheTop = moverHidden([box], box.x + box.w / 2, box.y + 8, prop.depth - 2);
    const inFront = moverHidden([box], box.x + box.w / 2, box.y + box.h + 40, prop.depth + 2);
    expect(onTheTop).toBe(true);
    expect(inFront).toBe(false);
  });

  it("hides the walker who stands just beside the UT Tower crown", () => {
    const prop = landmark("courthouse", 13, 14);
    const box = boxFor(prop, "Austin");
    // The green shirt in the close-up sat a couple of pixels outside the
    // narrow shaft, at the height of the roof, on a sidewalk behind the lot.
    const beside = moverHidden([box], box.x + box.w + 2, box.y + 18, prop.depth - 5);
    const downTheStreet = moverHidden([box], box.x + box.w + 80, box.y + 18, prop.depth - 5);
    expect(beside).toBe(true);
    expect(downTheStreet).toBe(false);
  });
});

describe("an outer ring", () => {
  const ring = {
    map: { tiles: 22, period: 3, u0: -3, v0: -3, u1: 25, v1: 25 },
    buildings: [{ id: 1, type: "rowhouse", x: -2, y: 11, status: "complete", targetStories: 2, storiesBuilt: 2, variant: 1 }],
    landmarks: [],
    parks: [],
    sideQuests: [],
  };

  it("paints the new streets for every theme", () => {
    const light = lightingAtMinutes(12 * 60);
    for (const theme of ["Denver", "Austin", "Tokyo", "Flagstaff", "Boston"]) {
      const ground = paintGroundPixels(ring, light, { theme });
      const frame = ground.length / 4;
      expect(frame).toBeGreaterThan(SCENE_W * SCENE_H);
      let opaque = 0;
      for (let i = 3; i < ground.length; i += 4) if (ground[i] === 255) opaque += 1;
      expect(opaque).toBeGreaterThan(1000);
      const house = paintPropPixels(listProps(ring)[0], light, theme, ring.map);
      expect(house).not.toBeNull();
      expect(house.w).toBeGreaterThan(8);
    }
  });
});
