// POST /api/sync used to wait on fillEfforts before answering. That
// fill can spend several Strava detail calls, each with an 8s timeout,
// so Log run felt stuck after the runs were already stored. These tests
// call the real handler against the JSON file store. Strava's list
// fetch and the effort fill are stubbed so the clock is the only thing
// under test.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const user = vi.hoisted(() => ({ id: "runner" }));
const fill = vi.hoisted(() => ({
  started: 0,
  finished: 0,
  delayMs: 500,
}));

vi.mock("@/lib/session", () => ({
  getUserId: async () => user.id,
}));

vi.mock("@/lib/strava", async () => {
  const actual = await vi.importActual("@/lib/strava");
  return {
    ...actual,
    validTokens: async () => ({
      accessToken: "token",
      refreshToken: "refresh",
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    }),
    fetchActivitiesSince: async () => ({
      activities: [
        {
          stravaId: "501",
          type: "Run",
          date: "2026-06-01",
          miles: 4,
          seconds: 2400,
          title: "tempo",
          seq: 1,
        },
      ],
      truncated: false,
    }),
  };
});

vi.mock("@/lib/effortFill", async () => {
  const actual = await vi.importActual("@/lib/effortFill");
  return {
    ...actual,
    async fillEfforts() {
      fill.started += 1;
      await new Promise((resolve) => setTimeout(resolve, fill.delayMs));
      fill.finished += 1;
      return { filled: 1, paused: false };
    },
  };
});

import { POST as syncStrava } from "@/app/api/sync/route.js";
import { getStore, resetStoreCache } from "./db.js";

let dir;
let logs;

beforeEach(async () => {
  delete process.env.DATABASE_URL;
  delete process.env.DATABASE_URL_UNPOOLED;
  dir = await mkdtemp(path.join(tmpdir(), "mc-sync-"));
  process.env.CITY_STORE_PATH = path.join(dir, "store.json");
  resetStoreCache();
  user.id = "runner";
  fill.started = 0;
  fill.finished = 0;
  fill.delayMs = 500;
  logs = vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(async () => {
  logs.mockRestore();
  resetStoreCache();
  delete process.env.CITY_STORE_PATH;
  await rm(dir, { recursive: true, force: true });
});

describe("POST /api/sync", () => {
  it("returns the city before the medal-cache fill finishes, then logs the duration", async () => {
    const store = getStore();
    await store.ensureUser("runner");
    await store.createSave("runner", { name: "Block", city: "Denver", startMode: "all" });

    const started = Date.now();
    const response = await syncStrava();
    const elapsed = Date.now() - started;
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.newActivities).toHaveLength(1);
    expect(body.newActivities[0].stravaId).toBe("501");
    expect(body.city.summary.totalRunMiles).toBe(4);
    // The fill is slower than this window. A blocked handler would still
    // be inside fillEfforts here.
    expect(elapsed).toBeLessThan(fill.delayMs);
    expect(fill.finished).toBe(0);
    expect(logs.mock.calls.some((call) => call[0] === "strava sync finished")).toBe(true);

    await vi.waitFor(() => {
      expect(fill.started).toBe(1);
      expect(fill.finished).toBe(1);
    });
  });
});
