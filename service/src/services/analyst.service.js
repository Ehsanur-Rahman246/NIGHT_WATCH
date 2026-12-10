// src/services/analyst.service.js
// Owner: Member 2 (banking pipeline)
//
// ANALYST_VERDICT handling (Problem Statement §10.4).
//   - Money effect happens only if the referenced event has a stored HOLD that is still open.
//       FRAUD -> release the reservation to the sender
//       LEGIT -> capture it as a final debit (INTERNAL receiver is credited)
//   - In every other case the verdict has no money effect: not a HOLD, already resolved,
//     never processed, given up, still in the future, or not a money event.
//   - A FRAUD verdict on a TRANSFER marks its payee as a confirmed fraudster,
//     whatever was decided about that transfer (held, approved or declined).
//   - A repeated verdict changes nothing more.

import { getHold } from '../state/ledger.store.js';
import { findEventBySeq } from '../state/history.store.js';
import { releaseHold, captureHold } from './ledger.service.js';

/**
 * Apply one analyst verdict. Call it for a valid, new ANALYST_VERDICT event
 * (the response itself is the plain ACK, built by decision.service.js).
 *
 * Returns what happened: { moneyEffect: 'RELEASED' | 'CAPTURED' | null, confirmedPayee: string | null }
 */
export function applyAnalystVerdict(session, ev) {
  const result = { moneyEffect: null, confirmedPayee: null };
  const { ref_seq: refSeq, verdict } = ev;

  // The referenced event must have been processed. Unknown, future or given-up seqs do nothing.
  const refEvent = findEventBySeq(session, refSeq);
  if (!refEvent) return result;

  // 1) Money effect: only for an open hold stored under that seq.
  const hold = getHold(session, refSeq);
  if (hold && hold.open) {
    if (verdict === 'FRAUD' && releaseHold(session, refSeq)) {
      result.moneyEffect = 'RELEASED';
    } else if (verdict === 'LEGIT' && captureHold(session, refSeq)) {
      result.moneyEffect = 'CAPTURED';
    }
  }

  // 2) Confirmed fraud payee: any FRAUD verdict on a TRANSFER, regardless of its decision.
  if (verdict === 'FRAUD' && refEvent.type === 'TRANSFER') {
    const payee = refEvent.counterparty?.account_id;
    if (payee !== undefined && payee !== null) {
      session.confirmedFraudPayees ??= new Set();
      session.confirmedFraudPayees.add(payee); // a Set, so a repeated verdict changes nothing
      result.confirmedPayee = payee;
    }
  }

  return result;
}