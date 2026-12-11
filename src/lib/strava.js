// Strava OAuth and activity fetch. Tokens stay in the store, which only
// route handlers can touch. The browser receives a redirect, never the
// client secret. Every value comes from the environment.
//
// Activity dates are the YYYY-MM-DD prefix of start_date_local. That
// string is the athlete's clock with a Z stuck on the end. Parsing it
// with Date and then reading the machine's local calendar moved a 5:30am
// run onto the previous day whenever the server was not on UTC.

import { calendarDayPrefix } from "./calendarDate.js";

const TOKEN_URL = "https://www.strava.com/oauth/token";
const AUTH_URL = "https://www.strava.com/oauth/authorize";
const API = "https://www.strava.com/api/v3";

// Strava pages are 200 activities. The cap is a safety stop, not the
// normal end of a history. A full last page at the cap sets truncated
// so the sync does not pretend the older runs were imported.
export const ACTIVITY_PAGE_SIZE = 200;
export const ACTIVITY_PAGE_CAP = 500;

export function stravaConfigured() {
  return Boolean(
    process.env.STRAVA_CLIENT_ID &&
      process.env.STRAVA_CLIENT_SECRET &&
      process.env.STRAVA_REDIRECT_URI,
  );
}

// Strava lists granted scopes on the callback, separated by commas.
// activity:read is the public-only box. activity:read_all is the one that
// includes private runs. The city is built from those runs, so the narrower
// box is not enough.
export function hasActivityReadAll(scope) {
  return String(scope || "")
    .split(/[\s,]+/)
    .filter(Boolean)
    .includes("activity:read_all");
}

export function authorizeUrl(state, { force = false } = {}) {
  const url = new URL(AUTH_URL);
  url.searchParams.set("client_id", process.env.STRAVA_CLIENT_ID);
  url.searchParams.set("redirect_uri", process.env.STRAVA_REDIRECT_URI);
  url.searchParams.set("response_type", "code");
  // force shows the checkboxes again after a connect that skipped private runs.
  url.searchParams.set("approval_prompt", force ? "force" : "auto");
  url.searchParams.set("scope", "read,activity:read_all");
  url.searchParams.set("state", state);
  return url.toString();
}

async function tokenRequest(body) {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });
  const json = await response.json();
  if (!response.ok) {
    throw new Error(json.message || "Strava token request failed");
  }
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    expiresAt: new Date(json.expires_at * 1000).toISOString(),
    athleteId: json.athlete?.id ?? null,
  };
}

export function exchangeCode(code) {
  return tokenRequest({
    client_id: process.env.STRAVA_CLIENT_ID,
    client_secret: process.env.STRAVA_CLIENT_SECRET,
    code,
    grant_type: "authorization_code",
  });
}

export function refreshTokens(tokens) {
  return tokenRequest({
    client_id: process.env.STRAVA_CLIENT_ID,
    client_secret: process.env.STRAVA_CLIENT_SECRET,
    grant_type: "refresh_token",
    refresh_token: tokens.refreshToken,
  });
}

export async function validTokens(store, userId) {
  const tokens = await store.getTokens(userId);
  if (!tokens) return null;
  const expires = new Date(tokens.expiresAt).getTime();
  if (Number.isFinite(expires) && expires - Date.now() > 5 * 60 * 1000) return tokens;
  try {
    const next = await refreshTokens(tokens);
    await store.saveTokens(userId, next);
    console.log("strava token refreshed");
    return next;
  } catch {
    // The message from Strava can echo request details. The status is enough.
    console.error("strava token refresh failed");
    throw new Error("Strava login expired. Connect again.");
  }
}

// Prefer sport_type. Strava's older `type` field says "Run" for a trail
// run, and the simulator would then miss the trail name. Both spellings
// land in rules.types.run, so the miles still build the city.
export function stravaActivityType(activity) {
  const sport = activity?.sport_type || activity?.type || "Workout";
  if (sport === "TrailRun" || sport === "Trail Run") return "TrailRun";
  return sport;
}

// The bakery counts runs by the watch, not by UTC. start_date is UTC.
// start_date_local is the clock the athlete saw. Keep that string whole.
// The simulator reads the hour out of the text and must not convert zones.
export function stravaStartLocal(activity) {
  const local = activity?.start_date_local;
  return typeof local === "string" && local ? local : "";
}

// The athlete's calendar day. start_date_local wins. Its prefix is
// already that day, so this does not convert timezones. start_date is
// the UTC instant and is used only when the local string is missing.
export function localDay(iso) {
  return calendarDayPrefix(iso);
}

export function activityDay(activity) {
  const local = activity?.start_date_local;
  if (typeof local === "string" && local.trim()) return localDay(local);
  return localDay(activity?.start_date);
}

// `after` is a unix second. Strava returns newest-first pages.
// `options.maxPages` is for tests. The route uses the cap above.
export async function fetchActivitiesSince(accessToken, afterUnix, options = {}) {
  const pageSize = ACTIVITY_PAGE_SIZE;
  const maxPages = options.maxPages ?? ACTIVITY_PAGE_CAP;
  const activities = [];
  let truncated = false;
  for (let page = 1; page <= maxPages; page++) {
    const url = new URL(`${API}/athlete/activities`);
    url.searchParams.set("after", String(Math.max(0, Math.floor(afterUnix))));
    url.searchParams.set("page", String(page));
    url.searchParams.set("per_page", String(pageSize));
    const response = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!response.ok) {
      console.error("strava activities request failed", response.status);
      throw new Error(
        response.status === 401 || response.status === 403
          ? "Strava refused the activity read. Connect again and allow all activities."
          : "Strava did not return activities. Try Log run again.",
      );
    }
    const batch = await response.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    for (const a of batch) {
      const date = activityDay(a);
      // Why: a distance that rounds to 0.00 is not a run. Storing it
      // used to start an empty lot and count toward the courthouse.
      const miles = Math.round((Number(a.distance) / 1609.344) * 100) / 100;
      if (!date || !(miles > 0)) continue;
      const when = a.start_date || a.start_date_local;
      activities.push({
        stravaId: String(a.id),
        type: stravaActivityType(a),
        date,
        miles,
        seconds: a.moving_time || 0,
        title: a.name || "",
        seq: Math.floor(new Date(when).getTime() / 1000) || 0,
        startLocal: stravaStartLocal(a),
      });
    }
    if (batch.length < pageSize) break;
    if (page === maxPages) truncated = true;
  }
  console.log("strava activities fetched", activities.length, truncated ? "truncated" : "complete");
  return { activities, truncated };
}

// The list endpoint does not include best_efforts. Those are on the
// single activity. The caller caches the result, including an empty list,
// so this id is not requested again. The status is all the log gets: the
// body can contain the athlete's other stats, and the token must not be
// printed either.
export async function fetchActivityDetail(accessToken, stravaId) {
  let response;
  try {
    response = await fetch(`${API}/activities/${encodeURIComponent(stravaId)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    console.error("strava activity detail failed");
    return { status: "error" };
  }
  if (response.status === 429) return { status: "limited" };
  if (response.status === 401 || response.status === 403) return { status: "unauthorized" };
  if (response.status === 404) return { status: "missing" };
  if (!response.ok) {
    console.error("strava activity detail failed", response.status);
    return { status: "error" };
  }
  const activity = await response.json().catch(() => null);
  if (!activity || typeof activity !== "object") return { status: "error" };
  return { status: "ok", activity };
}
