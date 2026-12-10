import { isDatabaseReady } from '../config/database.js';
import Hold from '../models/Hold.model.js';

export async function saveHold(sessionId, hold) {
  if (!isDatabaseReady()) return false;
  try {
    await Hold.updateOne(
      { session_id: sessionId, ref_seq: hold.ref_seq },
      {
        $set: {
          account_id: hold.account_id,
          amount: hold.amount,
          rail: hold.rail,
          counterparty_account_id: hold.counterparty_account_id,
          status: hold.status || 'OPEN',
          created_ts: hold.created_ts,
          resolved_ts: hold.resolved_ts,
        },
      },
      { upsert: true },
    );
    return true;
  } catch {
    return false;
  }
}

export async function saveHolds(sessionId, holds) {
  if (!isDatabaseReady() || !holds) return false;
  try {
    const operations = Array.from(holds.values ? holds.values() : holds).map((hold) => ({
      updateOne: {
        filter: { session_id: sessionId, ref_seq: hold.ref_seq },
        update: {
          $set: {
            account_id: hold.account_id,
            amount: hold.amount,
            rail: hold.rail,
            counterparty_account_id: hold.counterparty_account_id,
            status: hold.status || 'OPEN',
            created_ts: hold.created_ts,
            resolved_ts: hold.resolved_ts,
          },
        },
        upsert: true,
      },
    }));
    if (operations.length === 0) return true;
    await Hold.bulkWrite(operations, { ordered: false });
    return true;
  } catch {
    return false;
  }
}
