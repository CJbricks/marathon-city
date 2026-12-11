// A calendar day written as YYYY-MM-DD. JavaScript's Date rolls
// 2026-02-31 into March, so a check that only matches the digits is
// not enough. The same digits have to come back out of UTC.

export function isCalendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

// The first ten characters of an ISO timestamp, when they are a real
// day. This does not call getFullYear or getDate, so the machine's
// timezone cannot move the day.
export function calendarDayPrefix(iso) {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(String(iso ?? "").trim());
  if (!match || !isCalendarDate(match[1])) return "";
  return match[1];
}
