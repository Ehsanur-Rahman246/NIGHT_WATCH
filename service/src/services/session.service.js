import { getSession as getStoredSession, setSession, deleteSession } from '../state/sessionState.store.js';
import { clearBuffer } from '../state/eventBuffer.store.js';
import env from '../config/env.js';

export { getStoredSession as getSession };

function normalizeAccount(account) {
  const openingBalance = Number.isFinite(account.balance) ? account.balance : 0;
  return {
    account_id: account.account_id,
    customer_id: account.customer_id,
    balance: openingBalance,
    openingBalance,
    ledgerBalance: openingBalance,
    availableBalance: openingBalance,
    reservedAmount: 0,
    frozen: false,
  };
}

export function createSessionFromStart(ev) {
  const config = ev.config || {};
  const accounts = new Map();
  for (const account of config.accounts || []) {
    accounts.set(account.account_id, normalizeAccount(account));
  }

  const session = {
    session_id: ev.session_id,
    config: {
      ...config,
      gap_timeout_ms: Number.isFinite(config.gap_timeout_ms)
        ? config.gap_timeout_ms
        : env.defaultGapTimeoutMs,
    },
    status: 'ACTIVE',
    accounts,
    rawRuleset: config.rules || null,
    ruleset: null,
    compiledResult: null,
    nextExpectedSeq: 1,
    skipToSeq: 0,
    responses: new Map(),
    openHolds: new Map(),
    confirmedFraudPayees: new Set(),
    holdCountsByHour: new Map(),
    gapTimer: null,
    createdAt: new Date(),
    lastActivityAt: Date.now(),
  };

  setSession(session);
  return session;
}

export function getAccount(session, accountId) {
  if (!session || !session.accounts) return null;
  return session.accounts.get(accountId) || null;
}

export function allAccounts(session) {
  if (!session || !session.accounts) return [];
  return Array.from(session.accounts.values());
}

export function markSessionEnded(session) {
  if (!session) return;
  session.status = 'ENDED';
  session.lastActivityAt = Date.now();
}

export function removeSession(sessionId) {
  clearBuffer(sessionId);
  return deleteSession(sessionId);
}
