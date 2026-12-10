// src/services/freeze.service.js
// Owner: Member 2 (banking pipeline)
//
// Account freezing (Problem Statement §10.5).
//   - A freeze lasts for the rest of the night and cannot be undone,
//     so there is deliberately no unfreeze function.
//   - A frozen account declines every later money-out event at step 2.
//   - Money coming in is never affected by a freeze.

import { getAccount } from '../state/ledger.store.js';

/** True if the account exists and is frozen. Unknown accounts are not frozen. */
export function isFrozen(session, accountId) {
  const acc = getAccount(session, accountId);
  return acc ? acc.frozen === true : false;
}

/** Freeze the account permanently. Returns false if the account is unknown. */
export function freezeAccount(session, accountId) {
  const acc = getAccount(session, accountId);
  if (!acc) return false;
  acc.frozen = true;
  return true;
}

/** The FREEZE action object for the response's `actions` array (step 6). */
export function buildFreezeAction(accountId) {
  return { type: 'FREEZE', account_id: accountId };
}

/**
 * Step 6 of the pipeline. Call after the hold-capacity step.
 * Freezes only when the FINAL decision is DECLINE and a matched DECLINE rule
 * had freeze: true (evalResult.freeze). Returns the `actions` array.
 */
export function applyFreeze(session, ev, decision, evalFreeze) {
  if (decision === 'DECLINE' && evalFreeze === true && freezeAccount(session, ev.account_id)) {
    return [buildFreezeAction(ev.account_id)];
  }
  return [];
}