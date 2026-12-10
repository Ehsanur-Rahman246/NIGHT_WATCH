// service/src/engine/facts/eventFacts.js
// Owner: Member 2 (banking pipeline)

import { deepGet } from '../../utils/deepGet.js';

const PREFIX = 'event.';

/**
 * Value of an "event.<path>" fact on the current event.
 *
 * Returns the value,
 *         null      if the field is absent or null on this event,
 *         undefined if the keyword is not an event fact at all.
 */
export const resolveEventFact = (keyword, event) => {
  if (!keyword.startsWith(PREFIX)) return undefined;
  return deepGet(event, keyword.slice(PREFIX.length));
};