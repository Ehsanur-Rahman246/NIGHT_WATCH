// service/tests/unit/decision.test.js
// Owner: Member 2 (banking pipeline)

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../src/engine/evaluator/ruleEvaluator.js', () => ({
  evaluateRules: vi.fn(),
}));

vi.mock('../../src/services/ruleset.service.js', () => ({
  applyCompiledRuleset: vi.fn(),
}));

import { evaluateRules } from '../../src/engine/evaluator/ruleEvaluator.js';
import { applyCompiledRuleset } from '../../src/services/ruleset.service.js';
import { processEventInSequence } from '../../src/services/decision.service.js';
import { getHistory } from '../../src/state/history.store.js';

const customer = {
  id: 'C-1',
  segment: 'SALARIED',
  age_band: '26-35',
  account_age_days: 365,
  last_active_days: 1,
  avg_monthly_out: 30000,
  home_geo: 'Dhaka',
};

const startSession = (balance = 50000, holdCapacity = 1) => {
  const session = {};
  const startEv = {
    session_id: 'S-1',
    seq: 1,
    type: 'SESSION_START',
    ts: '2026-12-10T22:00:00+06:00',
    received_at: '2026-12-10T22:00:00+06:00',
    config: {
      night_start: '2026-12-10T22:00:00+06:00',
      night_end: '2026-12-11T04:00:00+06:00',
      hold_capacity_per_hour: holdCapacity,
      gap_timeout_ms: 1500,
      accounts: [
        { account_id: 'A-1', customer_id: 'C-1', balance },
        { account_id: 'A-2', customer_id: 'C-2', balance: 10000 },
      ],
      rules: { version: 'R-1', default: { decision: 'APPROVE', reason: 'NONE' }, rules: [] },
    },
  };
  const res = processEventInSequence(session, startEv, { ok: true });
  return { session, res };
};

const makeTransfer = (seq, ts, amount, overrides = {}) => ({
  session_id: 'S-1',
  seq,
  type: 'TRANSFER',
  ts,
  received_at: ts,
  customer,
  account_id: 'A-1',
  amount,
  rail: 'NPSB',
  device_id: 'D-1',
  geo: 'Dhaka',
  counterparty: { account_id: 'X-1', bank: 'Bank', name: 'Payee', first_seen: null },
  ...overrides,
});

describe('decision.service 7-step banking pipeline', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    applyCompiledRuleset.mockReturnValue(true);
    evaluateRules.mockReturnValue({
      decision: 'APPROVE',
      reasonCodes: ['NONE'],
      matchedRules: [],
      freeze: false,
      facts: {},
    });
  });

  it('handles SESSION_START, RULES_UPDATE compilation failure (422), and non-money ACKs', () => {
    const { session, res } = startSession();
    expect(res).toEqual([
      200,
      { decision: 'ACK', reason_codes: ['NONE'], matched_rules: [], actions: [] },
    ]);

    applyCompiledRuleset.mockReturnValueOnce(false);
    const badUpdate = processEventInSequence(
      session,
      {
        session_id: 'S-1',
        seq: 2,
        type: 'RULES_UPDATE',
        ts: '2026-12-10T22:05:00+06:00',
        rules: {},
      },
      { ok: false },
    );
    expect(badUpdate).toEqual([422, { error: 'COMPILATION_FAILED' }]);
    expect(getHistory(session)).toHaveLength(2); // 422 still takes its seq turn

    const loginRes = processEventInSequence(session, {
      session_id: 'S-1',
      seq: 3,
      type: 'LOGIN',
      ts: '2026-12-10T22:06:00+06:00',
      customer,
      device_id: 'D-1',
      geo: 'Dhaka',
      success: true,
    });
    expect(loginRes).toEqual([
      200,
      { decision: 'ACK', reason_codes: ['NONE'], matched_rules: [], actions: [] },
    ]);
    expect(evaluateRules).not.toHaveBeenCalled();
  });

  it('runs step 3 funds check before rules and handles exact balance', () => {
    const { session } = startSession(10000);

    const [st1, body1] = processEventInSequence(
      session,
      makeTransfer(2, '2026-12-10T22:10:00+06:00', 10001),
    );
    expect(st1).toBe(200);
    expect(body1).toMatchObject({
      decision: 'DECLINE',
      reason_codes: ['INSUFFICIENT_FUNDS'],
      matched_rules: [],
      actions: [],
      balance_after: 10000,
    });
    expect(body1.facts).toBeUndefined();
    expect(evaluateRules).not.toHaveBeenCalled();

    // Exact balance reaches rule engine
    const [st2, body2] = processEventInSequence(
      session,
      makeTransfer(3, '2026-12-10T22:11:00+06:00', 10000),
    );
    expect(st2).toBe(200);
    expect(body2.decision).toBe('APPROVE');
    expect(body2.balance_after).toBe(0);
    expect(evaluateRules).toHaveBeenCalledTimes(1);
  });

  it('enforces step 5 hold capacity per Dhaka hour without changing matched_rules', () => {
    const { session } = startSession(50000, 1);

    evaluateRules.mockReturnValue({
      decision: 'HOLD',
      reasonCodes: ['ACCOUNT_TAKEOVER'],
      matchedRules: ['R-1'],
      freeze: false,
      facts: { 'f.mins_since_sim_swap': 10 },
    });

    // 1st HOLD in hour 22 -> stays HOLD, reserves 10000
    const [, b1] = processEventInSequence(
      session,
      makeTransfer(2, '2026-12-10T22:10:00+06:00', 10000),
    );
    expect(b1.decision).toBe('HOLD');
    expect(b1.reason_codes).toEqual(['ACCOUNT_TAKEOVER']);
    expect(b1.matched_rules).toEqual(['R-1']);
    expect(b1.balance_after).toBe(40000);

    // 2nd HOLD in hour 22 -> capacity exceeded -> APPROVE with HOLD_CAPACITY_EXCEEDED, matched_rules preserved
    const [, b2] = processEventInSequence(
      session,
      makeTransfer(3, '2026-12-10T22:50:00+06:00', 5000),
    );
    expect(b2.decision).toBe('APPROVE');
    expect(b2.reason_codes).toEqual(['HOLD_CAPACITY_EXCEEDED']);
    expect(b2.matched_rules).toEqual(['R-1']);
    expect(b2.balance_after).toBe(35000);

    // Next Dhaka hour (23) has fresh capacity
    const [, b3] = processEventInSequence(
      session,
      makeTransfer(4, '2026-12-10T23:00:00+06:00', 5000),
    );
    expect(b3.decision).toBe('HOLD');
    expect(b3.balance_after).toBe(30000);
  });

  it('freezes account at step 6, declines later money-out at step 2, but still credits step 1 money-in', () => {
    const { session } = startSession(50000);

    evaluateRules.mockReturnValueOnce({
      decision: 'DECLINE',
      reasonCodes: ['ACCOUNT_TAKEOVER'],
      matchedRules: ['R-FREEZE'],
      freeze: true,
      facts: { 'counterparty.is_new': true },
    });

    const [, declineRes] = processEventInSequence(
      session,
      makeTransfer(2, '2026-12-10T22:10:00+06:00', 20000),
    );
    expect(declineRes.decision).toBe('DECLINE');
    expect(declineRes.actions).toEqual([{ type: 'FREEZE', account_id: 'A-1' }]);
    expect(declineRes.balance_after).toBe(50000);
    expect(declineRes.facts).toEqual({ 'counterparty.is_new': true });

    // Step 2 blocks later money-out without calling rule engine
    vi.clearAllMocks();
    const [, frozenRes] = processEventInSequence(
      session,
      makeTransfer(3, '2026-12-10T22:15:00+06:00', 1000),
    );
    expect(frozenRes).toMatchObject({
      decision: 'DECLINE',
      reason_codes: ['ACCOUNT_FROZEN'],
      matched_rules: [],
      actions: [],
      balance_after: 50000,
    });
    expect(frozenRes.facts).toBeUndefined();
    expect(evaluateRules).not.toHaveBeenCalled();

    // Step 1 money-in still credits a frozen account without calling rule engine
    const [, salaryRes] = processEventInSequence(session, {
      session_id: 'S-1',
      seq: 4,
      type: 'SALARY_CREDIT',
      ts: '2026-12-10T22:20:00+06:00',
      received_at: '2026-12-10T22:20:00+06:00',
      customer,
      account_id: 'A-1',
      amount: 25000,
      source: 'ACME Corp',
    });
    expect(salaryRes).toMatchObject({
      decision: 'APPROVE',
      reason_codes: ['NONE'],
      matched_rules: [],
      actions: [],
      balance_after: 75000,
    });
    expect(salaryRes.facts).toBeUndefined();
    expect(evaluateRules).not.toHaveBeenCalled();
  });

  it('appends history AFTER rule evaluation and applies ANALYST_VERDICT side effects', () => {
    const { session } = startSession(50000, 5);
    let historyLenDuringEval = -1;
    evaluateRules.mockImplementation((_ev, _ruleset, state) => {
      historyLenDuringEval = getHistory(state).length;
      return {
        decision: 'HOLD',
        reasonCodes: ['MULE_ACTIVITY'],
        matchedRules: ['R-MULE'],
        freeze: false,
        facts: {},
      };
    });

    processEventInSequence(
      session,
      makeTransfer(2, '2026-12-10T22:10:00+06:00', 10000, {
        rail: 'INTERNAL',
        counterparty: { account_id: 'A-2', bank: 'Byte City', name: 'Mule', first_seen: null },
      }),
    );
    // Only SESSION_START (seq 1) was in history during seq 2's evaluation
    expect(historyLenDuringEval).toBe(1);
    expect(getHistory(session)).toHaveLength(2);

    // FRAUD verdict releases hold and marks A-2 as confirmed fraudster
    const [vStatus, vBody] = processEventInSequence(session, {
      session_id: 'S-1',
      seq: 3,
      type: 'ANALYST_VERDICT',
      ts: '2026-12-10T22:12:00+06:00',
      received_at: '2026-12-10T22:12:00+06:00',
      ref_seq: 2,
      verdict: 'FRAUD',
    });
    expect(vStatus).toBe(200);
    expect(vBody).toEqual({
      decision: 'ACK',
      reason_codes: ['NONE'],
      matched_rules: [],
      actions: [],
    });
    expect(session.confirmedFraudPayees.has('A-2')).toBe(true);
  });

  it('returns 400 UNKNOWN_ACCOUNT without appending to history when account is missing', () => {
    const { session } = startSession(50000);
    const res = processEventInSequence(
      session,
      makeTransfer(2, '2026-12-10T22:10:00+06:00', 1000, { account_id: 'A-UNKNOWN' }),
    );
    expect(res).toEqual([400, { error: 'UNKNOWN_ACCOUNT' }]);
    expect(getHistory(session)).toHaveLength(1);
  });
});
