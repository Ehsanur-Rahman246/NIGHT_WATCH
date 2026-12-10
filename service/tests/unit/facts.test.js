// service/tests/unit/facts.test.js
// Owner: Member 2 (banking pipeline)

import { describe, it, expect } from 'vitest';
import { resolveEventFact } from '../../src/engine/facts/eventFacts.js';
import { resolveBuiltinFact, BUILTIN_FACT_NAMES } from '../../src/engine/facts/builtinFacts.js';
import { getLedger } from '../../src/state/ledger.store.js';
import { appendHistory } from '../../src/state/history.store.js';
import { reserve } from '../../src/services/ledger.service.js';

const baseCustomer = (overrides = {}) => ({
  id: 'C-101',
  segment: 'SALARIED',
  age_band: '26-35',
  account_age_days: 500,
  last_active_days: 2,
  avg_monthly_out: 30000,
  home_geo: 'Rajshahi',
  ...overrides,
});

const makeSession = (balance = 80000) => {
  const session = {
    config: {
      hold_capacity_per_hour: 5,
      accounts: [{ account_id: 'A-101', customer_id: 'C-101', balance }],
    },
  };
  getLedger(session);
  return session;
};

const makeTransfer = (overrides = {}) => ({
  session_id: 'S-1',
  seq: 2,
  type: 'TRANSFER',
  ts: '2026-12-10T23:20:00+06:00',
  received_at: '2026-12-10T23:20:01+06:00',
  customer: baseCustomer(),
  account_id: 'A-101',
  amount: 15000,
  rail: 'NPSB',
  device_id: 'D-1',
  geo: 'Dhaka',
  counterparty: {
    account_id: 'X-900',
    bank: 'City Bank',
    name: 'Test Payee',
    first_seen: null,
  },
  memo: 'rent',
  ...overrides,
});

describe('eventFacts (event.*)', () => {
  it('resolves top-level and nested fields', () => {
    const ev = makeTransfer();
    expect(resolveEventFact('event.type', ev)).toBe('TRANSFER');
    expect(resolveEventFact('event.amount', ev)).toBe(15000);
    expect(resolveEventFact('event.customer.segment', ev)).toBe('SALARIED');
    expect(resolveEventFact('event.counterparty.bank', ev)).toBe('City Bank');
  });

  it('preserves empty string, zero, and false as present values', () => {
    const ev = makeTransfer({
      memo: '',
      customer: baseCustomer({ avg_monthly_out: 0 }),
      success: false,
    });
    expect(resolveEventFact('event.memo', ev)).toBe('');
    expect(resolveEventFact('event.customer.avg_monthly_out', ev)).toBe(0);
    expect(resolveEventFact('event.success', ev)).toBe(false);
  });

  it('returns null for absent fields, null fields, and non-object traversal', () => {
    const ev = makeTransfer({ memo: null });
    expect(resolveEventFact('event.memo', ev)).toBeNull();
    expect(resolveEventFact('event.counterparty.first_seen', ev)).toBeNull();
    expect(resolveEventFact('event.merchant.country', ev)).toBeNull();
    expect(resolveEventFact('event.amount.nested', ev)).toBeNull();
  });

  it('returns undefined for non-event keywords', () => {
    const ev = makeTransfer();
    expect(resolveEventFact('account.balance', ev)).toBeUndefined();
    expect(resolveEventFact('f.out_count_10m', ev)).toBeUndefined();
  });
});

describe('builtinFacts (8 built-ins)', () => {
  it('defines all 8 built-in facts and returns undefined for unknown keywords', () => {
    expect(BUILTIN_FACT_NAMES).toHaveLength(8);
    const session = makeSession();
    expect(resolveBuiltinFact('risk.score', makeTransfer(), session)).toBeUndefined();
  });

  it('account.balance returns available balance before current money-out event, null otherwise', () => {
    const session = makeSession(80000);
    reserve(session, makeTransfer({ seq: 2, amount: 20000 }));

    const nextOut = makeTransfer({ seq: 3, amount: 10000 });
    expect(resolveBuiltinFact('account.balance', nextOut, session)).toBe(60000);

    const salary = {
      seq: 4,
      type: 'SALARY_CREDIT',
      ts: '2026-12-10T23:25:00+06:00',
      customer: baseCustomer(),
      account_id: 'A-101',
      amount: 5000,
    };
    expect(resolveBuiltinFact('account.balance', salary, session)).toBeNull();
  });

  it('txn.hour extracts Dhaka hour 0-23 for money-out events only', () => {
    const session = makeSession();
    expect(
      resolveBuiltinFact('txn.hour', makeTransfer({ ts: '2026-12-11T00:05:00+06:00' }), session),
    ).toBe(0);
    expect(
      resolveBuiltinFact('txn.hour', makeTransfer({ ts: '2026-12-10T23:59:59+06:00' }), session),
    ).toBe(23);
    expect(
      resolveBuiltinFact(
        'txn.hour',
        { seq: 2, type: 'LOGIN', ts: '2026-12-10T23:59:59+06:00', customer: baseCustomer() },
        session,
      ),
    ).toBeNull();
  });

  it('txn.geo_is_home checks geo === customer.home_geo only for money-out events carrying geo', () => {
    const session = makeSession();
    expect(resolveBuiltinFact('txn.geo_is_home', makeTransfer({ geo: 'Rajshahi' }), session)).toBe(
      true,
    );
    expect(resolveBuiltinFact('txn.geo_is_home', makeTransfer({ geo: 'Dhaka' }), session)).toBe(
      false,
    );
    expect(
      resolveBuiltinFact(
        'txn.geo_is_home',
        {
          seq: 2,
          type: 'MFS_CASHOUT',
          ts: '2026-12-10T23:20:00+06:00',
          customer: baseCustomer(),
          account_id: 'A-101',
          amount: 1000,
          agent_id: 'AG-1',
          geo: 'Rajshahi',
        },
        session,
      ),
    ).toBe(true);

    // CARD_TXN and BILL_PAY do not carry geo
    expect(
      resolveBuiltinFact(
        'txn.geo_is_home',
        {
          seq: 3,
          type: 'CARD_TXN',
          ts: '2026-12-10T23:20:00+06:00',
          customer: baseCustomer(),
          account_id: 'A-101',
          amount: 500,
        },
        session,
      ),
    ).toBeNull();
    expect(
      resolveBuiltinFact(
        'txn.geo_is_home',
        {
          seq: 4,
          type: 'BILL_PAY',
          ts: '2026-12-10T23:20:00+06:00',
          customer: baseCustomer(),
          account_id: 'A-101',
          amount: 500,
        },
        session,
      ),
    ).toBeNull();

    // LOGIN carries geo but is not a money-out event
    expect(
      resolveBuiltinFact(
        'txn.geo_is_home',
        {
          seq: 5,
          type: 'LOGIN',
          ts: '2026-12-10T23:20:00+06:00',
          customer: baseCustomer(),
          geo: 'Rajshahi',
        },
        session,
      ),
    ).toBeNull();
  });

  it('txn.amount_pct_of_monthly_avg computes floor(amount * 100 / max(1, avg_monthly_out))', () => {
    const session = makeSession();
    expect(
      resolveBuiltinFact(
        'txn.amount_pct_of_monthly_avg',
        makeTransfer({ amount: 15000, customer: baseCustomer({ avg_monthly_out: 30000 }) }),
        session,
      ),
    ).toBe(50);

    // Floors fractional percentages
    expect(
      resolveBuiltinFact(
        'txn.amount_pct_of_monthly_avg',
        makeTransfer({ amount: 10, customer: baseCustomer({ avg_monthly_out: 300 }) }),
        session,
      ),
    ).toBe(3);

    // Zero avg_monthly_out clamps divisor to 1
    expect(
      resolveBuiltinFact(
        'txn.amount_pct_of_monthly_avg',
        makeTransfer({ amount: 250, customer: baseCustomer({ avg_monthly_out: 0 }) }),
        session,
      ),
    ).toBe(25000);
  });

  it('counterparty.is_new and counterparty.first_seen_days apply to TRANSFER only', () => {
    const session = makeSession();
    const newTx = makeTransfer({ ts: '2026-12-10T23:20:00+06:00' });
    expect(resolveBuiltinFact('counterparty.is_new', newTx, session)).toBe(true);
    expect(resolveBuiltinFact('counterparty.first_seen_days', newTx, session)).toBeNull();

    const knownTx = makeTransfer({
      ts: '2026-12-11T00:05:00+06:00',
      counterparty: {
        account_id: 'X-900',
        bank: 'City Bank',
        name: 'Payee',
        first_seen: '2026-12-01',
      },
    });
    expect(resolveBuiltinFact('counterparty.is_new', knownTx, session)).toBe(false);
    expect(resolveBuiltinFact('counterparty.first_seen_days', knownTx, session)).toBe(10);

    const sameDayTx = makeTransfer({
      ts: '2026-12-10T23:59:59+06:00',
      counterparty: {
        account_id: 'X-900',
        bank: 'City Bank',
        name: 'Payee',
        first_seen: '2026-12-10',
      },
    });
    expect(resolveBuiltinFact('counterparty.first_seen_days', sameDayTx, session)).toBe(0);

    const cashout = {
      seq: 2,
      type: 'MFS_CASHOUT',
      ts: '2026-12-10T23:20:00+06:00',
      customer: baseCustomer(),
      account_id: 'A-101',
      amount: 1000,
    };
    expect(resolveBuiltinFact('counterparty.is_new', cashout, session)).toBeNull();
    expect(resolveBuiltinFact('counterparty.first_seen_days', cashout, session)).toBeNull();
  });

  it('counterparty.confirmed_fraud reflects session.confirmedFraudPayees for TRANSFER only', () => {
    const session = makeSession();
    const ev = makeTransfer();
    expect(resolveBuiltinFact('counterparty.confirmed_fraud', ev, session)).toBe(false);

    session.confirmedFraudPayees.add('X-900');
    expect(resolveBuiltinFact('counterparty.confirmed_fraud', ev, session)).toBe(true);

    const billPay = {
      seq: 3,
      type: 'BILL_PAY',
      ts: '2026-12-10T23:25:00+06:00',
      customer: baseCustomer(),
      account_id: 'A-101',
      amount: 500,
    };
    expect(resolveBuiltinFact('counterparty.confirmed_fraud', billPay, session)).toBeNull();
  });

  it('counterparty.mins_since_beneficiary_add finds latest matching BENEFICIARY_ADD and floors minutes', () => {
    const session = makeSession();
    expect(resolveBuiltinFact('counterparty.mins_since_beneficiary_add', makeTransfer(), session)).toBeNull();

    // Unrelated customer
    appendHistory(session, {
      seq: 2,
      type: 'BENEFICIARY_ADD',
      ts: '2026-12-10T23:00:00+06:00',
      customer: baseCustomer({ id: 'C-OTHER' }),
      beneficiary: { account_id: 'X-900', bank: 'City Bank', name: 'Other' },
    });
    // Matching customer, different beneficiary
    appendHistory(session, {
      seq: 3,
      type: 'BENEFICIARY_ADD',
      ts: '2026-12-10T23:02:00+06:00',
      customer: baseCustomer({ id: 'C-101' }),
      beneficiary: { account_id: 'X-OTHER', bank: 'City Bank', name: 'Other' },
    });
    // Older matching add
    appendHistory(session, {
      seq: 4,
      type: 'BENEFICIARY_ADD',
      ts: '2026-12-10T23:05:00+06:00',
      customer: baseCustomer({ id: 'C-101' }),
      beneficiary: { account_id: 'X-900', bank: 'City Bank', name: 'Payee' },
    });
    // Latest matching add (12m 59s before 23:20:00 -> 12 mins)
    appendHistory(session, {
      seq: 5,
      type: 'BENEFICIARY_ADD',
      ts: '2026-12-10T23:07:01+06:00',
      customer: baseCustomer({ id: 'C-101' }),
      beneficiary: { account_id: 'X-900', bank: 'City Bank', name: 'Payee' },
    });

    const tx = makeTransfer({ seq: 6, ts: '2026-12-10T23:20:00+06:00' });
    expect(resolveBuiltinFact('counterparty.mins_since_beneficiary_add', tx, session)).toBe(12);
  });
});
