// The typed distance on Log run. The form only asks for miles. The
// pace is filled in by the route so a made-up sprint cannot unlock the
// art museum. This file checks the number and the optional date.

import { isCalendarDate } from "./calendarDate.js";

export const MANUAL_MAX_MILES = 200;

// Hundredths, same as the simulator. 3.141 becomes 3.14. A value that
// is not a number stays null so the route can refuse it.
export function roundMiles(value) {
  const miles = Number(value);
  if (!Number.isFinite(miles)) return null;
  return Math.round(miles * 100) / 100;
}

// Round first. 0.004 used to pass `miles > 0` and then get stored as
// 0.00, which still counted as a run and could start an empty lot.
export function manualMiles(value) {
  const miles = roundMiles(value);
  if (miles == null || !(miles > 0) || miles > MANUAL_MAX_MILES) return null;
  return miles;
}

// No date means today. A present date has to be a real calendar day.
// 2026-02-31 is refused. An empty string is "the person did not pick
// one", which is today, same as a missing field.
export function manualDate(value, today) {
  if (value == null || value === "") return today;
  return isCalendarDate(value) ? value : null;
}
