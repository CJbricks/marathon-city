// The mapper is pure so a trail run can be checked without calling Strava.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { hasActivityReadAll, fetchActivitiesSince, localDay, stravaActivityType, stravaStartLocal } from "./strava.js";

const exec = promisify(execFile);

describe("stravaActivityType", () => {
  it("prefers sport_type and stores a trail run under the run list", () => {
    expect(stravaActivityType({ sport_type: "TrailRun", type: "Run" })).toBe("TrailRun");
    expect(stravaActivityType({ sport_type: "Trail Run", type: "Run" })).toBe("TrailRun");
    expect(stravaActivityType({ type: "TrailRun" })).toBe("TrailRun");
    expect(stravaActivityType({ sport_type: "Ride", type: "Run" })).toBe("Ride");
    expect(stravaActivityType({ sport_type: "GravelRide", type: "Ride" })).toBe("GravelRide");
    expect(stravaActivityType({ sport_type: "MountainBikeRide" })).toBe("MountainBikeRide");
    expect(stravaActivityType({ sport_type: "EBikeRide" })).toBe("EBikeRide");
    expect(stravaActivityType({ sport_type: "VirtualRide" })).toBe("VirtualRide");
    expect(stravaActivityType({ type: "Run" })).toBe("Run");
    expect(stravaActivityType({})).toBe("Workout");
  });
});

describe("stravaStartLocal", () => {
  it("keeps the watch time and ignores the UTC start", () => {
    expect(
      stravaStartLocal({
        start_date: "2024-04-02T11:59:00Z",
        start_date_local: "2024-04-02T05:59:00",
      }),
    ).toBe("2024-04-02T05:59:00");
    expect(stravaStartLocal({ start_date: "2024-04-02T11:59:00Z" })).toBe("");
    expect(stravaStartLocal(null)).toBe("");
  });
});

describe("localDay", () => {
  it("reads the date prefix and does not consult the process timezone", async () => {
    expect(localDay("2024-04-02T05:30:00Z")).toBe("2024-04-02");
    expect(localDay("2024-04-02T05:30:00")).toBe("2024-04-02");
    expect(localDay("not-a-date")).toBe("");
    expect(localDay("2026-02-31T00:00:00Z")).toBe("");
    const { stdout } = await exec(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
          import { localDay } from "./src/lib/strava.js";
          const day = localDay("2024-04-02T05:30:00Z");
          const shifted = new Date("2024-04-02T05:30:00Z");
          const z = (n) => String(n).padStart(2, "0");
          const viaClock = shifted.getFullYear() + "-" + z(shifted.getMonth() + 1) + "-" + z(shifted.getDate());
          if (day !== "2024-04-02") process.exit(1);
          if (viaClock === "2024-04-02") process.exit(2);
          console.log(viaClock);
        `,
      ],
      { cwd: process.cwd(), env: { ...process.env, TZ: "America/Denver" } },
    );
    expect(stdout.trim()).toBe("2024-04-01");
  });
});

describe("fetchActivitiesSince", () => {
  const activity = (id, extra) => ({
    id,
    sport_type: "Run",
    name: "run",
    distance: 5000,
    moving_time: 1800,
    start_date: "2024-04-01T18:00:00Z",
    start_date_local: "2024-04-02T05:30:00Z",
    ...extra,
  });

  it("uses the local prefix, skips a zero-mile row, and pages until a short page", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const page = Number(new URL(url).searchParams.get("page"));
      const batch =
        page === 1
          ? [
              activity(1),
              activity(2, { distance: 0 }),
              activity(3, { start_date_local: undefined, start_date: "2024-05-01T12:00:00Z" }),
              ...Array.from({ length: 197 }, (_, i) => activity(100 + i)),
            ]
          : [activity(9, { start_date_local: "2024-06-01T08:00:00Z" })];
      return { ok: true, status: 200, json: async () => batch };
    };
    try {
      const page = await fetchActivitiesSince("token", 0);
      expect(page.truncated).toBe(false);
      expect(page.activities.map((row) => row.stravaId)).toContain("1");
      expect(page.activities.map((row) => row.stravaId)).not.toContain("2");
      expect(page.activities.find((row) => row.stravaId === "1").date).toBe("2024-04-02");
      expect(page.activities.find((row) => row.stravaId === "3").date).toBe("2024-05-01");
      expect(page.activities.find((row) => row.stravaId === "9").date).toBe("2024-06-01");
      expect(page.activities).toHaveLength(200);
    } finally {
      globalThis.fetch = original;
    }
  });

  it("sets truncated when the last allowed page is still full", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => Array.from({ length: 200 }, (_, i) => activity(i + 1)),
    });
    try {
      const page = await fetchActivitiesSince("token", 0, { maxPages: 2 });
      expect(page.truncated).toBe(true);
      expect(page.activities).toHaveLength(400);
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe("hasActivityReadAll", () => {
  it("accepts only the scope that includes private runs", () => {
    expect(hasActivityReadAll("read,activity:read_all")).toBe(true);
    expect(hasActivityReadAll("read activity:read_all")).toBe(true);
    expect(hasActivityReadAll("read,activity:read")).toBe(false);
    expect(hasActivityReadAll("")).toBe(false);
  });
});
