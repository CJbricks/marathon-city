// POST /api/sync
// Log run. Pulls Strava activities that started after last_synced_at minus
// one hour, drops any id already stored on this city, then moves that
// city's last_synced_at to now. The hour of overlap is what keeps a run
// that was still uploading from being missed. The primary key
// (save id, Strava id) keeps the overlap from building it twice. Another
// saved city can still store the same Strava id for its own snapshot.
// An empty pull does not move the timestamp, and the client asks for a distance.
//
// New rows are written before the city is rebuilt. If that rebuild throws
// (a save with more buildings than lots), the rows stay. This route still
// answers 200 with a payload that flags the city and leaves out the layout.
// It does not delete or roll back the runs it just stored.
//
// fillEfforts is not on the response path. That helper can spend five
// Strava detail calls, each with an 8s timeout, plus a string of Postgres
// writes. Awaiting it held Log run after the eight new rows were already
// stored. The medal panel already asks POST /api/records for missing
// efforts when someone opens it, so the city can return first. after()
// still pre-warms a few of the new runs once the response is on its way.
// The duration log is the handler's own clock, and it does not include
// that later fill.

import { NextResponse, after as afterResponse } from "next/server";
import { getStore } from "@/lib/db";
import { fillEfforts } from "@/lib/effortFill";
import { callerOwns } from "@/lib/ownership";
import { cityPayload, degradedCityPayload } from "@/lib/payload";
import { utcToday } from "@/lib/replay";
import { getUserId } from "@/lib/session";
import { fetchActivitiesSince, validTokens } from "@/lib/strava";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sortNew(rows) {
  return [...rows].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.seq - b.seq));
}

async function rebuild(userId, saveId) {
  try {
    return await cityPayload(userId);
  } catch (error) {
    // Why: the runs are already in the store by the time we get here.
    // A thrown rebuild used to become a 500, and the phone showed a
    // failed sync for rows that were kept. Hand back the degraded
    // payload instead. Nothing in this branch deletes activities.
    console.error("city rebuild failed after sync", saveId, error);
    return degradedCityPayload(userId, error);
  }
}

function scheduleEffortFill(store, accessToken, fresh, save) {
  // Why: the medal still works if this never runs. Opening the panel
  // fills the same cache. afterResponse is Next's after(), renamed so
  // it does not clash with the unix `after` window below. It is what
  // keeps the fill off the Log run wait on Vercel. Vitest calls this
  // handler with no request scope, and after() throws there, so the
  // fill is started without waiting in that case too.
  const run = () =>
    fillEfforts(store, accessToken, fresh, save, utcToday()).catch(() => {
      console.error("strava effort cache skipped");
    });
  try {
    afterResponse(run);
  } catch {
    void run();
  }
}

async function handleSync() {
  const userId = await getUserId();
  const store = getStore();
  await store.ensureUser(userId);
  const save = await store.getSave(userId);
  if (!save) return NextResponse.json({ error: "No city yet." }, { status: 400 });
  // Why: the guest's sync clock starts empty, and the page used to treat
  // that as "pull this phone's Strava into the city on screen."
  if (!callerOwns(save, userId)) {
    return NextResponse.json({ error: "Only the owner can log runs on this city." }, { status: 403 });
  }

  if (save.demo) {
    const payload = await rebuild(userId, save.id);
    return NextResponse.json({ ...payload, needsManual: true, newActivities: [] });
  }

  let tokens;
  try {
    tokens = await validTokens(store, userId);
  } catch (error) {
    console.error("strava sync token refresh failed");
    return NextResponse.json({ error: error.message || "Strava login expired. Connect again." }, { status: 401 });
  }
  if (!tokens) {
    console.error("strava sync has no tokens");
    const payload = await rebuild(userId, save.id);
    return NextResponse.json({ ...payload, needsManual: true, newActivities: [] });
  }

  let after = 0;
  if (save.lastSyncedAt) {
    after = Math.floor(new Date(save.lastSyncedAt).getTime() / 1000) - 60 * 60;
  } else if (save.startMode === "date" && save.startDate) {
    after = Math.floor(new Date(`${save.startDate}T00:00:00Z`).getTime() / 1000);
  }
  console.log("strava sync start", save.startMode || "all", after > 0 ? "window" : "full history");

  let fetched;
  let truncated = false;
  try {
    const page = await fetchActivitiesSince(tokens.accessToken, after);
    fetched = page.activities;
    truncated = page.truncated;
  } catch (error) {
    console.error("strava sync fetch failed");
    return NextResponse.json(
      { error: error.message || "Strava did not return activities. Try Log run again." },
      { status: 502 },
    );
  }
  if (save.startMode === "date" && save.startDate) {
    fetched = fetched.filter((a) => a.date >= save.startDate);
  }
  const fresh = sortNew(await store.addActivities(userId, save.id, fetched));
  console.log("strava sync stored", fresh.length, "of", fetched.length);
  if (fresh.length === 0) {
    const payload = await rebuild(userId, save.id);
    return NextResponse.json({ ...payload, needsManual: true, newActivities: [], truncated });
  }

  // Timestamp moves only after the new rows are stored. A failed request
  // above never reaches this line, so the next press covers the same window.
  // The rebuild is after this write on purpose. If drawing the city throws,
  // these rows are already kept and rebuild() does not delete them.
  // A truncated pull does not move the clock. The newest pages were stored,
  // and the next Log run still asks for the same window instead of skipping
  // the older runs that did not fit.
  if (!truncated) {
    save.lastSyncedAt = new Date().toISOString();
    await store.saveCity(userId, save);
  }
  // The new runs are the ones most likely to move a record. A few detail
  // requests still happen, after this response. The rest wait for the
  // medal. A Strava failure in that fill does not change the city JSON.
  scheduleEffortFill(store, tokens.accessToken, fresh, save);
  const payload = await rebuild(userId, save.id);
  return NextResponse.json({ ...payload, needsManual: false, newActivities: fresh, truncated });
}

export async function POST() {
  const started = Date.now();
  try {
    return await handleSync();
  } finally {
    console.log("strava sync finished", Date.now() - started, "ms");
  }
}
