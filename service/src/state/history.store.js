// service/src/state/history.store.js
// Owner: Member 2 (banking pipeline)
//
// History = every valid, non-duplicate event already processed tonight,
// in seq order, whatever decision it got.
// Append AFTER processing, so the current event is never "earlier" than itself.
// It is never cleared on RULES_UPDATE.

const ensureHistory = (session) => {
  session.history ??= { events: [], bySeq: new Map() };
  return session.history;
};

export const appendHistory = (session, event) => {
  const history = ensureHistory(session);
  if (history.bySeq.has(event.seq)) return;

  history.events.push(event);
  history.bySeq.set(event.seq, event);
};

/** All earlier events, oldest first. Treat as read-only. */
export const getHistory = (session) => ensureHistory(session).events;

/** The processed event with this seq, or null (used by analyst verdicts). */
export const findEventBySeq = (session, seq) =>
  ensureHistory(session).bySeq.get(seq) ?? null;