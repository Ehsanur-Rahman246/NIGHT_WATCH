// src/services/hold.service.js
// Owner: Member 2 (banking pipeline)
//
// Hourly analyst capacity for HOLDs (Problem Statement §10.3).
//   - The hour is the Dhaka clock hour of the event's ts. ts is always sent as
//     +06:00, so ts.slice(0, 13) is "YYYY-MM-DDTHH" in Dhaka time.
//   - Only FINAL holds use capacity. A HOLD turned into APPROVE at step 5 does not.
//   - Capacity never comes back, even when an analyst resolves the hold.

import { getLedger } from '../state/ledger.store.js';

/** Capacity bucket of an event: "YYYY-MM-DDTHH" (Dhaka hour). */
export function holdHourKey(ev) {
  return ev.ts.slice(0, 13);
}

/** Holds the analysts can take per hour, from SESSION_START config. */
function capacityPerHour(session) {
  const cap = session.config?.hold_capacity_per_hour;
  return Number.isInteger(cap) && cap >= 0 ? cap : 0;
}

/** Final HOLDs already used in this event's hour. */
export function holdsUsedThisHour(session, ev) {
  return getLedger(session).holdCountByHour.get(holdHourKey(ev)) ?? 0;
}

/** True if this event's hour has no capacity left (step 5 trigger). */
export function isHoldCapacityExceeded(session, ev) {
  return holdsUsedThisHour(session, ev) >= capacityPerHour(session);
}

/**
 * Use one unit of capacity. Call only when the FINAL decision is HOLD
 * (after step 5), never for a HOLD that became APPROVE.
 */
export function consumeHoldCapacity(session, ev) {
  const map = getLedger(session).holdCountByHour;
  const key = holdHourKey(ev);
  map.set(key, (map.get(key) ?? 0) + 1);
}