// The JSON a page load and a Log run share. Activities in the response are
// already filtered to the active save's start date, and `city` was replayed
// with `asOf`. `saves` is the short list for the resume screen (name, start,
// miles). The browser caches this object and, while a run animates, replays
// the same function locally so it does not need a new request per frame.
// Replaying three cities is the same function as replaying one. The miles
// still come only from that city's own rows. `code` is the five digits
// another phone can type to open this same city. `isOwner` is false on
// that phone, so Reset, Log run, and Race day stay off. The owner id
// itself is not in this JSON. `records` is the medal:
// cached best efforts inside this city's date window. This file does not
// call Strava. A missing effort stays missing until the medal asks.
//
// A save can hold more buildings than the original square has lots.
// simulate.js appends rings for that, so the city comes back with a layout.
// This try/catch stays anyway. replay() used to throw from takeLot, and
// that throw left this function, so /api/session, /api/city/open, and
// /api/sync all failed on every device: this one payload replays every
// saved city, and one throw stopped the loop. Each save is still replayed
// on its own. If one replay throws, that save comes back with its id, name,
// theme, and run count, plus full/error, and without a layout. The others
// still build. The runs stay in the store. See docs/NOTES.md.
//
// listSaves, getSave, and getTokens do not depend on each other, and each
// city's listActivities is its own read. They run together so a Log run
// rebuild is not three sequential waits plus one query per saved city.

import { getStore, storageKind } from "./db.js";
import { cachedRecords } from "./effortFill.js";
import { isRunActivity, replay, utcToday, visibleActivities } from "./replay.js";
import { stravaConfigured } from "./strava.js";

// The page needs to know if this phone owns the city, not which account
// id does. ownerId stays on the server. isOwner is what hides Reset,
// Race day, and Log run when someone opened a city code.
function forClient(save, userId) {
  if (!save) return null;
  const { ownerId, ...rest } = save;
  return { ...rest, isOwner: ownerId === userId };
}

function isOutOfLots(error) {
  return /out of lots/i.test(error?.message || "");
}

function failureFlags(error) {
  if (isOutOfLots(error)) return { full: true, error: "out_of_lots" };
  return { full: false, error: "replay_failed" };
}

// Miles for the resume line when there is no layout to read them from.
// Hundredths match the simulator, so 2.5 stays 2.5.
function countRuns(activities) {
  let runs = 0;
  let miles = 0;
  for (const activity of activities || []) {
    if (!isRunActivity(activity)) continue;
    runs += 1;
    miles += Number(activity.miles) || 0;
  }
  return { runs, totalRunMiles: Math.round(miles * 100) / 100 };
}

function baseSummary(save, active, userId) {
  return {
    id: save.id,
    name: save.name,
    slot: save.slot,
    city: save.city,
    startMode: save.startMode,
    startDate: save.startDate,
    demo: Boolean(save.demo),
    code: save.code || null,
    active: Boolean(active),
    isOwner: save.ownerId === userId,
  };
}

async function replaySave(store, save, asOf) {
  const stored = await store.listActivities(save.id);
  const activities = visibleActivities(stored, save);
  // Why: takeLot throws when this save needs another building and every
  // lot is already taken. That used to reject the whole payload, so a
  // city that still fits would not load either. The runs were already
  // read above, so the count does not depend on the drawing.
  try {
    return { activities, city: replay(activities, save, asOf), failed: null };
  } catch (error) {
    console.error("city replay failed", save.id, error);
    return { activities, city: null, failed: error };
  }
}

function summarize(save, played, active, userId) {
  const summary = baseSummary(save, active, userId);
  if (!played.failed) {
    return {
      ...summary,
      totalRunMiles: played.city.summary.totalRunMiles,
      buildings: played.city.buildings.length,
    };
  }
  const stats = countRuns(played.activities);
  return {
    ...summary,
    totalRunMiles: stats.totalRunMiles,
    runs: stats.runs,
    ...failureFlags(played.failed),
  };
}

function presentSave(save, played, userId) {
  const client = forClient(save, userId);
  if (!client || !played?.failed) return client;
  const stats = countRuns(played.activities);
  return { ...client, ...failureFlags(played.failed), runs: stats.runs, totalRunMiles: stats.totalRunMiles };
}

export async function cityPayload(userId) {
  const store = getStore();
  await store.ensureUser(userId);
  // getSave follows a city code. listSaves does not, because a shared city
  // is not one of this browser's three slots. Tokens only decide
  // `connected`. None of these three reads needs the others.
  const [saves, playing, tokens] = await Promise.all([
    store.listSaves(userId),
    store.getSave(userId),
    store.getTokens(userId),
  ]);
  const asOf = utcToday();
  let active = null;
  let activePlayed = null;
  let activeActivities = [];
  let activeCity = null;
  const summaries = [];
  // Why: each replay starts with that city's own listActivities. Waiting
  // for Denver before asking for Austin added a round trip per save on
  // every session, city open, and Log run.
  const playedList = await Promise.all(saves.map((save) => replaySave(store, save, asOf)));
  for (let i = 0; i < saves.length; i += 1) {
    const save = saves[i];
    const played = playedList[i];
    const onScreen = playing ? save.id === playing.id : save.active;
    if (onScreen) {
      active = save;
      activePlayed = played;
      activeActivities = played.activities;
      activeCity = played.city;
    }
    summaries.push(summarize(save, played, onScreen, userId));
  }
  if (playing && !active) {
    const played = await replaySave(store, playing, asOf);
    active = playing;
    activePlayed = played;
    activeActivities = played.activities;
    activeCity = played.city;
  }
  // Read from the cache only. Opening the page must not call Strava;
  // the medal asks for a few missing efforts when someone taps it.
  const records = active
    ? await cachedRecords(store, activeActivities, active, asOf)
    : { rows: [], pending: false, runs: 0, cached: 0 };
  return {
    save: presentSave(active, activePlayed, userId),
    saves: summaries,
    activities: activeActivities,
    city: activeCity,
    asOf,
    records,
    connected: Boolean(tokens),
    stravaConfigured: stravaConfigured(),
    storage: storageKind(),
  };
}

// A route uses this when cityPayload itself throws after the runs are
// already stored. It lists the saves and counts runs. It does not replay,
// so the same out-of-lots error cannot fire again, and it does not delete
// activities. The city on screen is flagged. The others stay in the list.
export async function degradedCityPayload(userId, error) {
  const flags = failureFlags(error);
  const store = getStore();
  let listed = [];
  let playing = null;
  let tokens = null;
  try {
    await store.ensureUser(userId);
    listed = await store.listSaves(userId);
    playing = await store.getSave(userId);
    tokens = await store.getTokens(userId);
  } catch (listError) {
    console.error("city payload fallback could not read saves", userId, listError);
  }
  const summaries = [];
  let active = null;
  let activeActivities = [];
  const listedActivities = await Promise.all(
    listed.map(async (save) => {
      try {
        return visibleActivities(await store.listActivities(save.id), save);
      } catch (listError) {
        console.error("city payload fallback could not count runs", save.id, listError);
        return [];
      }
    }),
  );
  for (let i = 0; i < listed.length; i += 1) {
    const save = listed[i];
    const activities = listedActivities[i];
    const onScreen = playing ? save.id === playing.id : save.active;
    const stats = countRuns(activities);
    summaries.push({
      ...baseSummary(save, onScreen, userId),
      totalRunMiles: stats.totalRunMiles,
      runs: stats.runs,
      ...(onScreen ? flags : {}),
    });
    if (onScreen) {
      active = save;
      activeActivities = activities;
    }
  }
  if (playing && !active) {
    active = playing;
    try {
      activeActivities = visibleActivities(await store.listActivities(playing.id), playing);
    } catch (listError) {
      console.error("city payload fallback could not count runs", playing.id, listError);
    }
  }
  const stats = countRuns(activeActivities);
  const client = active
    ? { ...forClient(active, userId), ...flags, runs: stats.runs, totalRunMiles: stats.totalRunMiles }
    : null;
  return {
    save: client,
    saves: summaries,
    activities: activeActivities,
    city: null,
    asOf: utcToday(),
    records: { rows: [], pending: false, runs: stats.runs, cached: 0 },
    connected: Boolean(tokens),
    stravaConfigured: stravaConfigured(),
    storage: storageKind(),
  };
}
