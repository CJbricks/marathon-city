// Guest versus owner on the routes that used to share one save too freely.
// The store is the real JSON file. Only the cookie lookup is stubbed, so
// the handlers run the same checks production does.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const user = vi.hoisted(() => ({ id: "owner" }));

vi.mock("@/lib/session", () => ({
  getUserId: async () => user.id,
}));

import { POST as resetCity } from "@/app/api/city/reset/route.js";
import { POST as setRace } from "@/app/api/city/race/route.js";
import { POST as syncStrava } from "@/app/api/sync/route.js";
import { POST as syncManual } from "@/app/api/sync/manual/route.js";
import { getStore, resetStoreCache } from "./db.js";
import { manualDate, manualMiles } from "./manualRun.js";
import { shouldAutoSync, viewerOwns } from "./ownership.js";

let dir;

function post(url, body) {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
}

beforeEach(async () => {
  delete process.env.DATABASE_URL;
  delete process.env.DATABASE_URL_UNPOOLED;
  dir = await mkdtemp(path.join(tmpdir(), "mc-guest-"));
  process.env.CITY_STORE_PATH = path.join(dir, "store.json");
  resetStoreCache();
  user.id = "owner";
});

afterEach(async () => {
  resetStoreCache();
  delete process.env.CITY_STORE_PATH;
  await rm(dir, { recursive: true, force: true });
});

async function sharedCity() {
  const store = getStore();
  await store.ensureUser("owner");
  await store.ensureUser("guest");
  const save = await store.createSave("owner", {
    name: "Shared",
    city: "Boston",
    startMode: "all",
    demo: false,
  });
  await store.addActivities("owner", save.id, [
    { stravaId: "owner-run", type: "Run", date: "2024-06-01", miles: 5, seconds: 3000, title: "long", seq: 1 },
  ]);
  save.raceDate = "2026-04-20";
  save.raceName = "Boston";
  await store.saveCity("owner", save);
  await store.claimCode("guest", save.code);
  return save;
}

describe("guest routes", () => {
  it("lets the owner reset and only detaches a guest", async () => {
    const save = await sharedCity();
    user.id = "guest";
    const left = await resetCity();
    expect(left.status).toBe(200);
    const store = getStore();
    expect(await store.listSaves("owner")).toHaveLength(1);
    expect(await store.listActivities(save.id)).toHaveLength(1);
    expect(await store.getSave("guest")).toBeNull();

    user.id = "owner";
    const erased = await resetCity();
    expect(erased.status).toBe(200);
    expect(await store.listSaves("owner")).toEqual([]);
    expect(await store.listActivities(save.id)).toEqual([]);
  });

  it("refuses a guest Strava sync and a guest manual run", async () => {
    const save = await sharedCity();
    user.id = "guest";
    const synced = await syncStrava();
    expect(synced.status).toBe(403);
    const manual = await syncManual(post("http://local/api/sync/manual", { miles: 4 }));
    expect(manual.status).toBe(403);
    expect(await getStore().listActivities(save.id)).toHaveLength(1);
  });

  it("stores a rounded manual run for the owner and refuses a bad date or a zero", async () => {
    const save = await sharedCity();
    user.id = "owner";
    const zero = await syncManual(post("http://local/api/sync/manual", { miles: 0.004 }));
    expect(zero.status).toBe(400);
    const badDay = await syncManual(post("http://local/api/sync/manual", { miles: 3, date: "2026-02-31" }));
    expect(badDay.status).toBe(400);
    const ok = await syncManual(post("http://local/api/sync/manual", { miles: 3.141, date: "2024-06-02" }));
    expect(ok.status).toBe(200);
    const rows = await getStore().listActivities(save.id);
    expect(rows.map((row) => row.miles).sort()).toEqual([3.14, 5]);
    expect(rows.some((row) => row.date === "2024-06-02")).toBe(true);
    expect(manualMiles(0.004)).toBeNull();
    expect(manualMiles(0.005)).toBe(0.01);
    expect(manualDate("2026-02-31", "2026-12-11")).toBeNull();
    expect(manualDate("2024-02-29", "2026-12-11")).toBe("2024-02-29");
    expect(manualDate("", "2026-12-11")).toBe("2026-12-11");
  });

  it("refuses a guest race day and keeps the owner's date", async () => {
    const save = await sharedCity();
    user.id = "guest";
    const denied = await setRace(post("http://local/api/city/race", { raceDate: "2026-10-11", raceName: "Guest" }));
    expect(denied.status).toBe(403);
    expect((await getStore().getSave("owner")).raceDate).toBe("2026-04-20");
    expect((await getStore().getSave("owner")).raceName).toBe("Boston");

    user.id = "owner";
    const updated = await setRace(post("http://local/api/city/race", { raceDate: "2026-10-11", raceName: "Owner" }));
    expect(updated.status).toBe(200);
    expect((await getStore().getSave("owner")).raceName).toBe("Owner");
  });

  it("does not auto-sync a guest view", () => {
    const guest = { isOwner: false, demo: false, lastSyncedAt: null };
    const owner = { isOwner: true, demo: false, lastSyncedAt: null };
    expect(viewerOwns(guest)).toBe(false);
    expect(viewerOwns(owner)).toBe(true);
    expect(viewerOwns({})).toBe(true);
    expect(shouldAutoSync(guest, true)).toBe(false);
    expect(shouldAutoSync(owner, true)).toBe(true);
    expect(shouldAutoSync(owner, false)).toBe(false);
  });
});
