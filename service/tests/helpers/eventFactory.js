export const TS = '2026-12-10T22:30:00+06:00';

export const CUSTOMER = Object.freeze({
  id: 'C-1',
  segment: 'SALARIED',
  age_band: '26-35',
  avg_monthly_out: 30000,
  home_geo: 'Rajshahi',
  account_age_days: 1460,
  last_active_days: 1,
});

export function envelope(sessionId, seq, type, extra) {
  return {
    session_id: sessionId,
    seq,
    type,
    ts: TS,
    received_at: TS,
    ...extra,
  };
}

export function defaultRules() {
  return {
    version: 'R-1',
    default: { decision: 'APPROVE', reason: 'NONE' },
    rules: [
      {
        id: 'R-TEST',
        priority: 10,
        enabled: true,
        text: 'If the amount is 1000 Taka or more, decline it as card testing and keep checking the rest.',
      },
    ],
  };
}

export function sessionStart(options = {}) {
  const sessionId = options.session_id || 'S-TEST';
  const seq = options.seq || 1;
  return envelope(sessionId, seq, 'SESSION_START', {
    config: {
      night_start: TS,
      night_end: '2026-12-11T04:00:00+06:00',
      hold_capacity_per_hour: 100,
      gap_timeout_ms: options.gap_timeout_ms === undefined ? 1500 : options.gap_timeout_ms,
      accounts: options.accounts || [
        { account_id: 'A-1', customer_id: 'C-1', balance: 100000 },
      ],
      rules: options.rules || defaultRules(),
    },
  });
}

export function login(options = {}) {
  return envelope(options.session_id || 'S-TEST', options.seq || 2, 'LOGIN', {
    customer: options.customer || CUSTOMER,
    device_id: options.device_id || 'D-1',
    geo: options.geo || 'Dhaka',
    success: options.success === undefined ? true : options.success,
  });
}

export function transfer(options = {}) {
  return envelope(options.session_id || 'S-TEST', options.seq || 2, 'TRANSFER', {
    customer: options.customer || CUSTOMER,
    account_id: options.account_id || 'A-1',
    amount: options.amount === undefined ? 1000 : options.amount,
    rail: options.rail || 'NPSB',
    device_id: options.device_id || 'D-1',
    geo: options.geo || 'Dhaka',
    counterparty: options.counterparty || {
      account_id: 'X-1',
      bank: 'Eastern Bank',
      name: 'Payee',
      first_seen: null,
    },
    memo: options.memo,
  });
}

export function rulesUpdate(options = {}) {
  return envelope(options.session_id || 'S-TEST', options.seq || 3, 'RULES_UPDATE', {
    rules: options.rules || defaultRules(),
  });
}

export function sessionEnd(options = {}) {
  return envelope(options.session_id || 'S-TEST', options.seq || 99, 'SESSION_END', {});
}

export default {
  TS,
  CUSTOMER,
  envelope,
  defaultRules,
  sessionStart,
  login,
  transfer,
  rulesUpdate,
  sessionEnd,
};
