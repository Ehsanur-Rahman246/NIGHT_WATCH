// service/tests/unit/features.test.js
// Owner: Member 2 (banking pipeline)

import { describe, it, expect } from 'vitest';
import { FEATURE_NAMES, FEATURE_REGISTRY } from '../../src/engine/facts/featureRegistry.js';
import { resolveFeature } from '../../src/engine/facts/featureCalculator.js';

const customer = (id = 'C-1') => ({ id });

const transfer = (seq, ts, overrides = {}) => ({
  seq,
  type: 'TRANSFER',
  ts,
  customer: customer(),
  account_id: 'A-1',
  amount: 1000,
  device_id: 'D-1',
  counterparty: { account_id: 'X-1', first_seen: null },
  ...overrides,
});

const cashout = (seq, ts, overrides = {}) => ({
  seq,
  type: 'MFS_CASHOUT',
  ts,
  customer: customer(),
  account_id: 'A-1',
  amount: 1000,
  agent_id: 'AG-1',
  ...overrides,
});

const cardTxn = (seq, ts, overrides = {}) => ({
  seq,
  type: 'CARD_TXN',
  ts,
  customer: customer(),
  account_id: 'A-1',
  card_id: 'CARD-1',
  amount: 100,
  ...overrides,
});

const login = (seq, ts, overrides = {}) => ({
  seq,
  type: 'LOGIN',
  ts,
  customer: customer(),
  device_id: 'D-1',
  success: false,
  ...overrides,
});

describe('featureRegistry & featureCalculator', () => {
  it('registers all 49 features from the keyword table and returns undefined for unknown names', () => {
    expect(FEATURE_NAMES).toHaveLength(49);
    expect(FEATURE_REGISTRY.size).toBe(49);
    expect(resolveFeature('f.does_not_exist', transfer(1, '2026-12-10T23:00:00+06:00'), [])).toBeUndefined();
  });

  it('returns null when the current event lacks the feature key', () => {
    const history = [cardTxn(1, '2026-12-10T23:00:00+06:00')];
    const current = transfer(2, '2026-12-10T23:01:00+06:00'); // no card_id
    expect(resolveFeature('f.card_cnt_5m', current, history)).toBeNull();
    expect(resolveFeature('f.card_max_120m', current, history)).toBeNull();
  });

  it('enforces inclusive [t - W, t] window boundaries on both ends', () => {
    const t = '2026-12-10T23:30:00+06:00';
    const history = [
      transfer(1, '2026-12-10T23:14:59+06:00', { amount: 100 }), // 15m 01s ago -> excluded from 15m
      transfer(2, '2026-12-10T23:19:59+06:00', { amount: 111 }), // 10m 01s ago -> excluded from 10m, included in 15m
      transfer(3, '2026-12-10T23:20:00+06:00', { amount: 200 }), // exactly t - 10m -> included
      transfer(4, '2026-12-10T23:30:00+06:00', { amount: 300 }), // exactly t -> included
    ];
    const current = transfer(5, t, { amount: 999 });

    expect(resolveFeature('f.out_count_10m', current, history)).toBe(2);
    expect(resolveFeature('f.out_sum_15m', current, history)).toBe(611);
    expect(resolveFeature('f.out_sum_30m', current, history)).toBe(711);
  });

  it('excludes current event on standard features and includes it on the 6 *_inc features', () => {
    const t = '2026-12-10T23:20:00+06:00';

    // 1. f.out_sum_30m (excludes current) vs f.out_sum_30m_inc (includes current)
    const outHist = [transfer(1, '2026-12-10T23:10:00+06:00', { amount: 500 })];
    const outCur = transfer(2, t, { amount: 700 });
    expect(resolveFeature('f.out_sum_30m', outCur, outHist)).toBe(500);
    expect(resolveFeature('f.out_sum_30m_inc', outCur, outHist)).toBe(1200);

    // 2. f.card_max_30m (excludes current) vs f.card_max_120m (includes current)
    const cardHist = [cardTxn(1, '2026-12-10T23:05:00+06:00', { amount: 400 })];
    const cardCur = cardTxn(2, t, { amount: 900 });
    expect(resolveFeature('f.card_max_30m', cardCur, cardHist)).toBe(400);
    expect(resolveFeature('f.card_max_120m', cardCur, cardHist)).toBe(900);

    // 3. f.agents_90m (includes current MFS_CASHOUT; ignores non-qualifying TRANSFER)
    const agHist = [cashout(1, '2026-12-10T23:00:00+06:00', { agent_id: 'AG-1' })];
    expect(resolveFeature('f.agents_90m', cashout(2, t, { agent_id: 'AG-2' }), agHist)).toBe(2);
    expect(resolveFeature('f.agents_90m', transfer(2, t), agHist)).toBe(1);

    // 4. f.senders_15m, f.cp_senders_30m, f.senders_to_cp_60m (include current) vs f.payers_60m (excludes current)
    const payeeHist = [
      transfer(1, '2026-12-10T23:10:00+06:00', { account_id: 'A-1', counterparty: { account_id: 'X-1', first_seen: null } }),
    ];
    const payeeCur = transfer(2, t, { account_id: 'A-2', counterparty: { account_id: 'X-1', first_seen: null } });
    expect(resolveFeature('f.senders_15m', payeeCur, payeeHist)).toBe(2);
    expect(resolveFeature('f.cp_senders_30m', payeeCur, payeeHist)).toBe(2);
    expect(resolveFeature('f.senders_to_cp_60m', payeeCur, payeeHist)).toBe(2);
    expect(resolveFeature('f.payers_60m', payeeCur, payeeHist)).toBe(1);
  });

  it('returns 0 for empty count/sum/distinct and null for empty max/last/since', () => {
    const current = transfer(1, '2026-12-10T23:20:00+06:00');
    expect(resolveFeature('f.out_count_10m', current, [])).toBe(0);
    expect(resolveFeature('f.out_sum_15m', current, [])).toBe(0);
    expect(resolveFeature('f.payers_60m', current, [])).toBe(0);
    expect(resolveFeature('f.tr_max_60m', current, [])).toBeNull();
    expect(resolveFeature('f.last_memo', current, [])).toBeNull();
    expect(resolveFeature('f.mins_since_sim_swap', current, [])).toBeNull();
  });

  it('treats values of different JSON types as distinct (1 vs "1")', () => {
    const history = [
      cashout(1, '2026-12-10T23:00:00+06:00', { agent_id: 1 }),
      cashout(2, '2026-12-10T23:05:00+06:00', { agent_id: '1' }),
    ];
    const current = cashout(3, '2026-12-10T23:10:00+06:00', { agent_id: '1' });
    expect(resolveFeature('f.agents_90m', current, history)).toBe(2);
  });

  it('applies event filters, skips missing amounts, and does not fall back on last.*', () => {
    const history = [
      transfer(1, '2026-12-10T23:00:00+06:00', {
        amount: 5000,
        memo: 'old memo',
        counterparty: { account_id: 'X-1', first_seen: null },
      }),
      // Latest transfer has no memo -> f.last_memo must be null, not 'old memo'
      transfer(2, '2026-12-10T23:05:00+06:00', {
        amount: 10000,
        memo: null,
        counterparty: { account_id: 'X-2', first_seen: '2026-11-01' },
      }),
      login(3, '2026-12-10T23:06:00+06:00', { success: false }),
      login(4, '2026-12-10T23:07:30+06:00', { success: true }),
      cardTxn(5, '2026-12-10T23:12:00+06:00', { amount: 100 }),
      cardTxn(6, '2026-12-10T23:13:00+06:00', { amount: 101 }),
    ];

    const current = transfer(7, '2026-12-10T23:15:00+06:00');
    expect(resolveFeature('f.last_memo', current, history)).toBeNull();
    expect(resolveFeature('f.out_new_sum_90m', current, history)).toBe(5000);
    expect(resolveFeature('f.dev_big_60m', current, history)).toBe(1);
    expect(resolveFeature('f.cust_amt_60m', current, history)).toBe(15000);
    expect(resolveFeature('f.failed_logins_45m', current, history)).toBe(1);
    expect(resolveFeature('f.mins_since_fail', current, history)).toBe(9);
    // 23:07:30 to 23:15:00 = 7m 30s -> 7
    expect(resolveFeature('f.mins_since_login', current, history)).toBe(7);

    const currentCard = cardTxn(8, '2026-12-10T23:15:00+06:00');
    expect(resolveFeature('f.small_card_10m', currentCard, history)).toBe(1);
  });

  it('still sees history from before a RULES_UPDATE', () => {
    const history = [
      login(1, '2026-12-10T23:00:00+06:00', { success: false }),
      { seq: 2, type: 'RULES_UPDATE', ts: '2026-12-10T23:05:00+06:00', rules: {} },
      login(3, '2026-12-10T23:10:00+06:00', { success: false }),
    ];
    const current = transfer(4, '2026-12-10T23:20:00+06:00');
    expect(resolveFeature('f.failed_logins_45m', current, history)).toBe(2);
    expect(resolveFeature('f.failed_25m', current, history)).toBe(2);
  });
});
