// Turns a saved activity list into the city the screen draws.
// Both the route handlers and the browser call this, with the asOf date
// the server chose. Sharing that date matters: parks and streak vehicles
// are awarded only for weeks that have fully ended by asOf, so the two
// sides must agree or the animation would finish on a different skyline
// than the database.

import rules from "./rules.js";
import { simulate } from "./simulate.js";

export function utcToday(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

export function visibleActivities(activities, save) {
  if (!save || save.startMode !== "date" || !save.startDate) return activities;
  return activities.filter((a) => a.date >= save.startDate);
}

export function replay(activities, save, asOf = utcToday()) {
  // city is how Austin-only landmarks turn on. An old save with no city
  // is Denver, and simulate then ignores rules.cities.Austin.
  return simulate(visibleActivities(activities, save), {
    ...rules,
    asOfDate: asOf,
    city: save?.city || "Denver",
  });
}

// Trail runs sit in rules.types.run, so the flyover and the build animation
// treat them as runs. A ride still skips both. A run whose distance rounds
// to 0.00 is not a run: it used to start an empty lot and still increment
// the courthouse count.
export function isRunActivity(activity) {
  if (!activity || !rules.types.run.includes(activity.type)) return false;
  const miles = Math.round(Number(activity.miles) * 100) / 100;
  return Number.isFinite(miles) && miles > 0;
}

// Every 4th run longer than 5 miles gets the plane. `runs` includes the
// run being played, in chronological order.
export function shouldFlyPlane(runs, run) {
  if (!isRunActivity(run) || Number(run.miles) <= 5) return false;
  const n = runs.filter((r) => isRunActivity(r) && Number(r.miles) > 5).length;
  return n > 0 && n % 4 === 0;
}
