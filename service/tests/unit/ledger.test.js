// service/tests/unit/ledger.test.js
// Owner: Member 2 (banking pipeline)

import { describe, it, expect } from 'vitest';
import { getAccount, getHold, getLedger } from '../../src/state/ledger.store.js';
import { appendHistory } from '../../src/state/history.store.js';
import {
  applyMoneyIn,
  applyMoneyOut,
  getAvailableBalance,
} from '../../src/services/ledger.service.js';
import {
  consumeHoldCapacity,
  holdsUsedThisHour,
  isHoldCapacityExceeded,
} from '../../src/services/hold.service.js';
import { applyFreeze, isFrozen } from '../../src/services/freeze.service.js';
import { applyAnalystVerdict } from '../../src/services/analyst.service.js';

const makeSession = (holdCapacity = 2) => {
  const session = {
    config: {
      hold_capacity_per_hour: holdCapacity,
      accounts: [
        { account_id: 'A-1', customer_id: 'C-1', balance: 50000 },
        { account_id: 'A-2', customer_id: 'C-2', balance: 10000 },
      ],
    },
  };
  getLedger(session);
  return session;
};

describe('ledger, hold, freeze, and analyst services', () => {
  it('initializes balances and handles money-in and approved money-out', () => {
    const session = makeSession();
    expect(getAvailableBalance(session, 'A-1')).toBe(50000);
    expect(getAvailableBalance(session, 'A-MISSING')).toBeNull();

    const afterIn = applyMoneyIn(session, { account_id: 'A-1', amount: 5000 });
    expect(afterIn).toBe(55000);

    // Approved INTERNAL transfer debits sender and credits receiver immediately
    const afterInternal = applyMoneyOut(
      session,
      {
        seq: 2,
        type: 'TRANSFER',
        rail: 'INTERNAL',
        account_id: 'A-1',
        amount: 15000,
        counterparty: { account_id: 'A-2' },
      },
      'APPROVE',
    );
    expect(afterInternal).toBe(40000);
    expect(getAvailableBalance(session, 'A-2')).toBe(25000);

    // Declined transfer changes nothing
    const afterDecline = applyMoneyOut(
      session,
      { seq: 3, type: 'TRANSFER', rail: 'NPSB', account_id: 'A-1', amount: 5000 },
      'DECLINE',
    );
    expect(afterDecline).toBe(40000);
  });

  it('holds INTERNAL transfers without crediting receiver until LEGIT verdict, and releases on FRAUD', () => {
    const session = makeSession();

    const heldEv1 = {
      seq: 2,
      type: 'TRANSFER',
      rail: 'INTERNAL',
      account_id: 'A-1',
      amount: 12000,
      counterparty: { account_id: 'A-2' },
    };
    expect(applyMoneyOut(session, heldEv1, 'HOLD')).toBe(38000);
    appendHistory(session, heldEv1);

    const acc1 = getAccount(session, 'A-1');
    expect(acc1.ledgerBalance).toBe(50000);
    expect(acc1.reservedAmount).toBe(12000);
    expect(getAvailableBalance(session, 'A-2')).toBe(10000); // not credited yet

    // LEGIT verdict captures and credits A-2
    const v1 = applyAnalystVerdict(session, { seq: 3, type: 'ANALYST_VERDICT', ref_seq: 2, verdict: 'LEGIT' });
    expect(v1).toEqual({ moneyEffect: 'CAPTURED', confirmedPayee: null });
    expect(acc1.ledgerBalance).toBe(38000);
    expect(acc1.reservedAmount).toBe(0);
    expect(acc1.availableBalance).toBe(38000);
    expect(getAvailableBalance(session, 'A-2')).toBe(22000);
    expect(getHold(session, 2).open).toBe(false);

    // Repeated verdict on same seq is a no-op
    const vRepeat = applyAnalystVerdict(session, { seq: 4, type: 'ANALYST_VERDICT', ref_seq: 2, verdict: 'FRAUD' });
    expect(vRepeat.moneyEffect).toBeNull();
    expect(acc1.availableBalance).toBe(38000);

    // Second held transfer resolved as FRAUD releases reservation and marks confirmed fraudster
    const heldEv2 = {
      seq: 5,
      type: 'TRANSFER',
      rail: 'INTERNAL',
      account_id: 'A-1',
      amount: 8000,
      counterparty: { account_id: 'A-2' },
    };
    expect(applyMoneyOut(session, heldEv2, 'HOLD')).toBe(30000);
    appendHistory(session, heldEv2);

    const v2 = applyAnalystVerdict(session, { seq: 6, type: 'ANALYST_VERDICT', ref_seq: 5, verdict: 'FRAUD' });
    expect(v2).toEqual({ moneyEffect: 'RELEASED', confirmedPayee: 'A-2' });
    expect(acc1.availableBalance).toBe(38000);
    expect(acc1.reservedAmount).toBe(0);
    expect(getAvailableBalance(session, 'A-2')).toBe(22000);
    expect(session.confirmedFraudPayees.has('A-2')).toBe(true);
  });

  it('marks counterparty.confirmed_fraud on FRAUD verdict even if the TRANSFER was APPROVED or DECLINED', () => {
    const session = makeSession();
    const approvedTx = {
      seq: 2,
      type: 'TRANSFER',
      rail: 'NPSB',
      account_id: 'A-1',
      amount: 5000,
      counterparty: { account_id: 'X-FRAUD' },
    };
    appendHistory(session, approvedTx);

    const res = applyAnalystVerdict(session, {
      seq: 3,
      type: 'ANALYST_VERDICT',
      ref_seq: 2,
      verdict: 'FRAUD',
    });
    expect(res).toEqual({ moneyEffect: null, confirmedPayee: 'X-FRAUD' });
    expect(session.confirmedFraudPayees.has('X-FRAUD')).toBe(true);

    // Future/unknown ref_seq does nothing
    expect(
      applyAnalystVerdict(session, { seq: 4, type: 'ANALYST_VERDICT', ref_seq: 99, verdict: 'FRAUD' }),
    ).toEqual({ moneyEffect: null, confirmedPayee: null });
  });

  it('tracks hourly hold capacity per Dhaka hour and never refunds it on verdict', () => {
    const session = makeSession(1);
    const evH23 = { seq: 2, ts: '2026-12-10T23:10:00+06:00' };
    const evH23Later = { seq: 3, ts: '2026-12-10T23:55:00+06:00' };
    const evH00 = { seq: 4, ts: '2026-12-11T00:05:00+06:00' };

    expect(isHoldCapacityExceeded(session, evH23)).toBe(false);
    consumeHoldCapacity(session, evH23);
    expect(holdsUsedThisHour(session, evH23)).toBe(1);
    expect(isHoldCapacityExceeded(session, evH23Later)).toBe(true);
    expect(isHoldCapacityExceeded(session, evH00)).toBe(false);
  });

  it('applies permanent freeze only on final DECLINE with freeze=true', () => {
    const session = makeSession();
    expect(applyFreeze(session, { account_id: 'A-1' }, 'HOLD', true)).toEqual([]);
    expect(isFrozen(session, 'A-1')).toBe(false);

    expect(applyFreeze(session, { account_id: 'A-1' }, 'DECLINE', false)).toEqual([]);
    expect(isFrozen(session, 'A-1')).toBe(false);

    expect(applyFreeze(session, { account_id: 'A-1' }, 'DECLINE', true)).toEqual([
      { type: 'FREEZE', account_id: 'A-1' },
    ]);
    expect(isFrozen(session, 'A-1')).toBe(true);
  });
});
