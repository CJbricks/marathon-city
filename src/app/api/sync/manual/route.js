// POST /api/sync/manual
// Used when Strava had nothing new, or when there is no connection. The
// typed distance becomes an ordinary run and goes through the same replay
// as a synced one. 10:00 per mile is a stand-in pace: the form only asks
// for distance, and a made-up sprint would unlock the Art Museum by accident.
// There is no startLocal either. Inventing 5:59am would unlock Rockman's
// Bakery on an Austin save. A typed run has no watch time, so it does not count.
//
// The typed run is stored before the rebuild, same as a Strava sync. If the
// city is out of lots, the run stays and the response is still success.

import { NextResponse } from "next/server";
import { getStore } from "@/lib/db";
import { manualDate, manualMiles } from "@/lib/manualRun";
import { callerOwns } from "@/lib/ownership";
import { cityPayload, degradedCityPayload } from "@/lib/payload";
import { utcToday } from "@/lib/replay";
import { getUserId } from "@/lib/session";

export async function POST(request) {
  const userId = await getUserId();
  const body = await request.json().catch(() => ({}));
  // Why: round before the range check. 0.004 is greater than 0 and then
  // becomes 0.00, which the simulator would keep as an empty run.
  const miles = manualMiles(body.miles);
  if (miles == null) {
    return NextResponse.json({ error: "Enter a distance in miles." }, { status: 400 });
  }
  const date = manualDate(body.date, utcToday());
  // Why: activity_date is text. "2026-02-31" used to be stored, and replay
  // then threw, so the whole city opened as the error card.
  if (!date) {
    return NextResponse.json({ error: "That date is not a real day." }, { status: 400 });
  }
  const store = getStore();
  await store.ensureUser(userId);
  const save = await store.getSave(userId);
  if (!save) return NextResponse.json({ error: "No city yet." }, { status: 400 });
  if (!callerOwns(save, userId)) {
    return NextResponse.json({ error: "Only the owner can log runs on this city." }, { status: 403 });
  }

  const now = new Date();
  const activity = {
    stravaId: `manual-${now.getTime()}`,
    type: "Run",
    date,
    miles,
    seconds: Math.round(miles * 10 * 60),
    title: "Manual run",
    seq: Math.floor(now.getTime() / 1000),
  };
  const fresh = await store.addActivities(userId, save.id, [activity]);
  save.lastSyncedAt = now.toISOString();
  await store.saveCity(userId, save);
  // Why: the row is already stored. A thrown rebuild must not turn into
  // an error response, or the phone would say the distance was not added.
  let payload;
  try {
    payload = await cityPayload(userId);
  } catch (error) {
    console.error("city rebuild failed after manual sync", save.id, error);
    payload = await degradedCityPayload(userId, error);
  }
  return NextResponse.json({ ...payload, needsManual: false, newActivities: fresh });
}
