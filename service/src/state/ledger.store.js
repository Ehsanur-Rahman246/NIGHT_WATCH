// service/src/state/ledger.store.js
// Owner: Member 2 (banking pipeline)
//
// All money state hangs off the session object, so nights stay isolated.
// This file only stores data; the rules for changing it live in services/.

/** Build a fresh ledger from config.accounts (from SESSION_START). */
export const createLedger = (configAccounts = []) => ({
  accounts: new Map(
    configAccounts.map(({ account_id, customer_id, balance }) => [
      account_id,
      {
        accountId: account_id,
        customerId: customer_id,
        ledgerBalance: balance,
        availableBalance: balance,
        reservedAmount: 0,
        frozen: false,
      },
    ]),
  ),
  holds: new Map(), // event seq -> hold record
  holdCountByHour: new Map(), // "YYYY-MM-DDTHH" -> final HOLDs used
});

/**
 * The session's ledger, created on first use.
 * Expects the SESSION_START config at session.config.
 */
export const getLedger = (session) => {
  if (!session.ledger) {
    if (!session.config?.accounts) {
      throw new Error('session.config.accounts is missing');
    }
    session.ledger = createLedger(session.config.accounts);
  }
  session.confirmedFraudPayees ??= new Set();
  return session.ledger;
};

export const getAccount = (session, accountId) =>
  getLedger(session).accounts.get(accountId) ?? null;

export const getHold = (session, seq) =>
  getLedger(session).holds.get(seq) ?? null;

export const saveHold = (session, hold) => {
  getLedger(session).holds.set(hold.seq, hold);
};