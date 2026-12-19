// One save can need more buildings than the original square has lots.
// Those buildings go on a ring now, so the save builds. The try/catch in
// payload.js is still here: if replay throws, that one save is flagged
// and the saves around it still build. The map size is the real one.
// Nothing here grows map.blocks.
//
// cityPayload also reads each saved city's activities together, and it
// asks for the save list, the playing city, and the Strava tokens in one
// round. The overlap test below holds each of those reads open so a
// sequential wait would show up as a max of one in flight.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getStore, resetStoreCache } from "./db.js";
import { cityPayload } from "./payload.js";

const boom = vi.hoisted(() => ({ on: false }));

vi.mock("./replay.js", async () => {
  const actual = await vi.importActual("./replay.js");
  return {
    ...actual,
    replay(activities, save, asOf) {
      if (boom.on && save?.name === "Packed") {
        throw new Error("Out of lots: enlarge map.blocks in src/lib/rules.js");
      }
      return actual.replay(activities, save, asOf);
    },
  };
});

let dir;
let errors;

const run = (id, miles, date = "2020-01-01") => ({
  stravaId: id,
  type: "Run",
  date,
  miles,
  seconds: miles * 600,
  title: id,
  seq: 1,
});

beforeEach(async () => {
  delete process.env.DATABASE_URL;
  delete process.env.DATABASE_URL_UNPOOLED;
  dir = await mkdtemp(path.join(tmpdir(), "mc-payload-"));
  process.env.CITY_STORE_PATH = path.join(dir, "store.json");
  resetStoreCache();
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(async () => {
  boom.on = false;
  errors.mockRestore();
  resetStoreCache();
  delete process.env.CITY_STORE_PATH;
  await rm(dir, { recursive: true, force: true });
});

// 5000 miles is past every lot even if each building is the tallest type.
// The real rules decide that. This test does not stub the map.
const OVERFLOW_MILES = 5000;

describe("a city with more buildings than the square", () => {
  async function seed() {
    const store = getStore();
    await store.ensureUser("runner");
    const easy = await store.createSave("runner", { name: "Easy", city: "Denver", startMode: "all" });
    await store.addActivities("runner", easy.id, [run("easy", 3, "2024-03-01")]);
    const packed = await store.createSave("runner", { name: "Packed", city: "Austin", startMode: "all" });
    await store.addActivities("runner", packed.id, [run("packed", OVERFLOW_MILES, "2020-01-01")]);
    const later = await store.createSave("runner", { name: "Later", city: "Boston", startMode: "all" });
    await store.addActivities("runner", later.id, [run("later", 4, "2024-04-02")]);
    return { store, easy, packed, later };
  }

  it("builds the packed save on a ring and still builds the others", async () => {
    const { store, easy, packed, later } = await seed();
    const body = await cityPayload("runner");

    expect(body.save.name).toBe("Later");
    expect(body.save.full).toBeUndefined();
    expect(body.city.buildings.length).toBeGreaterThan(0);
    expect(body.city.summary.totalRunMiles).toBe(4);
    expect(body.activities).toHaveLength(1);

    const byName = Object.fromEntries(body.saves.map((save) => [save.name, save]));
    expect(byName.Easy).toMatchObject({ id: easy.id, city: "Denver", totalRunMiles: 3 });
    expect(byName.Easy.buildings).toBeGreaterThan(0);
    expect(byName.Easy.full).toBeUndefined();
    expect(byName.Later).toMatchObject({ id: later.id, city: "Boston", totalRunMiles: 4 });
    expect(byName.Later.buildings).toBeGreaterThan(0);

    expect(byName.Packed).toMatchObject({
      id: packed.id,
      name: "Packed",
      city: "Austin",
      totalRunMiles: OVERFLOW_MILES,
    });
    expect(byName.Packed.buildings).toBeGreaterThan(0);
    expect(byName.Packed.full).toBeUndefined();
    expect(byName.Packed.error).toBeUndefined();
    expect(await store.listActivities(packed.id)).toHaveLength(1);
    expect(errors).not.toHaveBeenCalled();
  });

  it("opens the packed city with a layout", async () => {
    const { store, packed } = await seed();
    await store.setActive("runner", packed.id);
    const body = await cityPayload("runner");

    expect(body.save).toMatchObject({
      id: packed.id,
      name: "Packed",
      city: "Austin",
    });
    expect(body.save.full).toBeUndefined();
    expect(body.save.totalRunMiles).toBeUndefined();
    expect(body.save.ownerId).toBeUndefined();
    expect(body.city).not.toBeNull();
    expect(body.city.map.rings).toBeGreaterThan(0);
    expect(body.city.map.blocks).toBe(7);
    expect(body.city.map.tiles).toBe(22);
    expect(body.city.summary.totalRunMiles).toBe(OVERFLOW_MILES);
    expect(body.activities).toHaveLength(1);
    expect(body.activities[0].miles).toBe(OVERFLOW_MILES);

    const others = body.saves.filter((save) => save.id !== packed.id);
    expect(others).toHaveLength(2);
    for (const save of others) {
      expect(save.buildings).toBeGreaterThan(0);
      expect(save.full).toBeUndefined();
      expect(save.error).toBeUndefined();
    }
  });

  it("still flags one save when replay throws, and builds the others", async () => {
    boom.on = true;
    const { store, packed } = await seed();
    await store.setActive("runner", packed.id);
    const body = await cityPayload("runner");

    expect(body.save).toMatchObject({
      id: packed.id,
      name: "Packed",
      city: "Austin",
      runs: 1,
      totalRunMiles: OVERFLOW_MILES,
      full: true,
      error: "out_of_lots",
    });
    expect(body.city).toBeNull();
    const others = body.saves.filter((save) => save.id !== packed.id);
    expect(others).toHaveLength(2);
    for (const save of others) {
      expect(save.buildings).toBeGreaterThan(0);
      expect(save.full).toBeUndefined();
    }
    expect(await store.listActivities(packed.id)).toHaveLength(1);
    expect(errors).toHaveBeenCalledWith("city replay failed", packed.id, expect.any(Error));
  });
});

describe("city payload reads", () => {
  it("lists each city's activities together, and reads saves with the tokens", async () => {
    const store = getStore();
    await store.ensureUser("runner");
    const easy = await store.createSave("runner", { name: "Easy", city: "Denver", startMode: "all" });
    await store.addActivities("runner", easy.id, [run("easy", 3, "2024-03-01")]);
    const later = await store.createSave("runner", { name: "Later", city: "Boston", startMode: "all" });
    await store.addActivities("runner", later.id, [run("later", 4, "2024-04-02")]);

    const inflight = { activities: 0, maxActivities: 0, setup: 0, maxSetup: 0 };
    const hold = () => new Promise((resolve) => setTimeout(resolve, 40));
    const wrap = (name, bucket, maxKey) => {
      const original = store[name].bind(store);
      store[name] = async (...args) => {
        inflight[bucket] += 1;
        inflight[maxKey] = Math.max(inflight[maxKey], inflight[bucket]);
        try {
          await hold();
          return await original(...args);
        } finally {
          inflight[bucket] -= 1;
        }
      };
    };
    wrap("listActivities", "activities", "maxActivities");
    wrap("listSaves", "setup", "maxSetup");
    wrap("getSave", "setup", "maxSetup");
    wrap("getTokens", "setup", "maxSetup");

    const body = await cityPayload("runner");
    expect(body.save.name).toBe("Later");
    expect(body.saves).toHaveLength(2);
    expect(inflight.maxActivities).toBeGreaterThan(1);
    expect(inflight.maxSetup).toBeGreaterThan(1);
  });
});
