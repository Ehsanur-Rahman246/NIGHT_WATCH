// src/services/ledger.service.js
// Owner: Member 2 (banking pipeline)
//
// The only place that changes balances. Every function is synchronous, so once
// Member 1's per-session lock lets an event in, the balance changes cannot interleave.
//
// Invariant: availableBalance = ledgerBalance - reservedAmount

import { getAccount, getHold, saveHold } from '../state/ledger.store.js';

// ---------- reads ----------

/** Available balance of an account, or null if the account is unknown. */
export function getAvailableBalance(session, accountId) {
  const acc = getAccount(session, accountId);
  return acc ? acc.availableBalance : null;
}

// ---------- basic moves ----------

/** Money in. Always works, even for a frozen account. */
export function credit(session, accountId, amount) {
  const acc = getAccount(session, accountId);
  if (!acc) return false;
  acc.ledgerBalance += amount;
  acc.availableBalance += amount;
  return true;
}

/** Final debit of an approved money-out event. */
export function debit(session, accountId, amount) {
  const acc = getAccount(session, accountId);
  if (!acc) return false;
  acc.ledgerBalance -= amount;
  acc.availableBalance -= amount;
  return true;
}

// ---------- holds ----------

/**
 * Reserve the amount for a HOLD and store the open hold under the event's seq.
 * Lowers availableBalance; ledgerBalance stays until an analyst says LEGIT.
 */
export function reserve(session, ev) {
  const acc = getAccount(session, ev.account_id);
  if (!acc) return false;

  acc.reservedAmount += ev.amount;
  acc.availableBalance -= ev.amount;

  saveHold(session, {
    seq: ev.seq,
    accountId: ev.account_id,
    amount: ev.amount,
    type: ev.type,
    // Only an INTERNAL transfer has a receiver to credit on LEGIT.
    receiverAccountId:
      ev.type === 'TRANSFER' && ev.rail === 'INTERNAL' ? ev.counterparty?.account_id ?? null : null,
    open: true,
    resolution: null, // 'FRAUD' | 'LEGIT'
  });
  return true;
}

/** FRAUD verdict: give the reservation back to the sender. */
export function releaseHold(session, seq) {
  const hold = getHold(session, seq);
  if (!hold || !hold.open) return false;

  const acc = getAccount(session, hold.accountId);
  if (!acc) return false;

  acc.reservedAmount -= hold.amount;
  acc.availableBalance += hold.amount;

  hold.open = false;
  hold.resolution = 'FRAUD';
  return true;
}

/** LEGIT verdict: turn the reservation into a final debit (and credit an INTERNAL receiver). */
export function captureHold(session, seq) {
  const hold = getHold(session, seq);
  if (!hold || !hold.open) return false;

  const acc = getAccount(session, hold.accountId);
  if (!acc) return false;

  acc.reservedAmount -= hold.amount;
  acc.ledgerBalance -= hold.amount; // availableBalance already lowered at reserve time

  if (hold.receiverAccountId) {
    credit(session, hold.receiverAccountId, hold.amount);
  }

  hold.open = false;
  hold.resolution = 'LEGIT';
  return true;
}

// ---------- step 1 and step 7 of the pipeline ----------

/** Step 1: SALARY_CREDIT / REMITTANCE_IN. Returns balance_after. */
export function applyMoneyIn(session, ev) {
  credit(session, ev.account_id, ev.amount);
  return getAvailableBalance(session, ev.account_id);
}

/**
 * Step 7: apply the money effect of a money-out event and return balance_after.
 *   APPROVE -> debit sender; INTERNAL transfer also credits the receiver now
 *   HOLD    -> reserve (receiver is NOT credited yet)
 *   DECLINE -> no change
 */
export function applyMoneyOut(session, ev, decision) {
  if (decision === 'APPROVE') {
    debit(session, ev.account_id, ev.amount);
    if (ev.type === 'TRANSFER' && ev.rail === 'INTERNAL') {
      credit(session, ev.counterparty?.account_id, ev.amount);
    }
  } else if (decision === 'HOLD') {
    reserve(session, ev);
  }
  return getAvailableBalance(session, ev.account_id);
}