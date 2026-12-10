const { getSession, setSession, deleteSession } = require('../state/sessionState.store');
const { clearBuffer } = require('../state/eventBuffer.store');
const env = require('../config/env');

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

function createSessionFromStart(ev) {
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

function getAccount(session, accountId) {
  if (!session || !session.accounts) return null;
  return session.accounts.get(accountId) || null;
}

function allAccounts(session) {
  if (!session || !session.accounts) return [];
  return Array.from(session.accounts.values());
}

function markSessionEnded(session) {
  if (!session) return;
  session.status = 'ENDED';
  session.lastActivityAt = Date.now();
}

function removeSession(sessionId) {
  clearBuffer(sessionId);
  return deleteSession(sessionId);
}

module.exports = {
  getSession,
  createSessionFromStart,
  getAccount,
  allAccounts,
  markSessionEnded,
  removeSession,
};
