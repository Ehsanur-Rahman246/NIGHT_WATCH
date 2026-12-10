// service/src/utils/dateTime.js
// Owner: Member 2 (banking pipeline)
//
// Every timestamp arrives as YYYY-MM-DDTHH:MM:SS+06:00 (Dhaka time),
// so the Dhaka date and hour can be read straight from the string.
// Never use getHours() / getDate(): they use the server's time zone.

export const MS_PER_MINUTE = 60_000;
export const MS_PER_DAY = 86_400_000;

/** Epoch milliseconds of an ISO timestamp. */
export const toMs = (ts) => Date.parse(ts);

/** Dhaka clock hour, 0-23. */
export const dhakaHour = (ts) => Number(ts.slice(11, 13));

/** Dhaka calendar date, "YYYY-MM-DD". */
export const dhakaDate = (ts) => ts.slice(0, 10);

/** Bucket for hold capacity, e.g. "2026-12-10T23". */
export const dhakaHourKey = (ts) => ts.slice(0, 13);

/** Calendar days from firstSeen ("YYYY-MM-DD") to the event's Dhaka date. */
export const calendarDaysSince = (ts, firstSeen) =>
  Math.round(
    (Date.parse(`${dhakaDate(ts)}T00:00:00Z`) -
      Date.parse(`${firstSeen}T00:00:00Z`)) /
      MS_PER_DAY,
  );

/** Whole minutes from pastTs to ts, rounded down. */
export const minutesBetween = (pastTs, ts) =>
  Math.floor((toMs(ts) - toMs(pastTs)) / MS_PER_MINUTE);

/** True if pastTs lies in [ts - windowMinutes, ts], both ends included. */
export const isWithinWindow = (pastTs, ts, windowMinutes) => {
  const end = toMs(ts);
  const past = toMs(pastTs);
  return past >= end - windowMinutes * MS_PER_MINUTE && past <= end;
};