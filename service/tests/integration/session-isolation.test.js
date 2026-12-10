import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import eventFactory from '../helpers/eventFactory.js';

vi.mock('../../src/services/decision.service.js', () => ({
  processEventInSequence: vi.fn(),
}));
vi.mock('../../src/services/ruleset.service.js', () => ({
  compileAndPrepareRuleset: vi.fn(),
  compileRuleset: vi.fn(),
  applyCompiledRuleset: vi.fn(),
}));

import * as decisionService from '../../src/services/decision.service.js';
import * as rulesetService from '../../src/services/ruleset.service.js';
import app from '../../src/app.js';
import { resetSequencingState } from '../../src/services/sequencing.service.js';

function postEvent(event) {
  return request(app)
    .post('/decide')
    .set('Content-Type', 'application/json')
    .send(JSON.stringify(event));
}

beforeEach(() => {
  vi.clearAllMocks();
  resetSequencingState();
  rulesetService.compileAndPrepareRuleset.mockImplementation(async (raw) => ({
    ok: true,
    ruleset: { version: raw.version, default: raw.default, rules: [] },
    errors: [],
  }));
  decisionService.processEventInSequence.mockImplementation(async (session, ev) => {
    const account = session.accounts.get(ev.account_id);
    account.availableBalance -= ev.amount;
    account.ledgerBalance -= ev.amount;
    return [
      200,
      {
        decision: 'APPROVE',
        reason_codes: ['NONE'],
        matched_rules: [],
        actions: [],
        balance_after: account.availableBalance,
        facts: {},
        explanation: 'approved',
      },
    ];
  });
});

describe('session isolation', () => {
  it('keeps balances and sequence positions separate for each session', async () => {
    const startA = eventFactory.sessionStart({
      session_id: 'S-A',
      accounts: [{ account_id: 'A-1', customer_id: 'C-A', balance: 1000 }],
    });
    const startB = eventFactory.sessionStart({
      session_id: 'S-B',
      accounts: [{ account_id: 'A-1', customer_id: 'C-B', balance: 5000 }],
    });

    await postEvent(startA).expect(200);
    await postEvent(startB).expect(200);

    const a2 = await postEvent(
      eventFactory.transfer({ session_id: 'S-A', seq: 2, amount: 100 }),
    );
    const b2 = await postEvent(
      eventFactory.transfer({ session_id: 'S-B', seq: 2, amount: 200 }),
    );

    expect(a2.body.balance_after).toBe(900);
    expect(b2.body.balance_after).toBe(4800);

    const a3 = await postEvent(
      eventFactory.transfer({ session_id: 'S-A', seq: 3, amount: 50 }),
    );
    const b3 = await postEvent(
      eventFactory.transfer({ session_id: 'S-B', seq: 3, amount: 300 }),
    );

    expect(a3.body.balance_after).toBe(850);
    expect(b3.body.balance_after).toBe(4500);
  });

  it('never falls back to another session for an unknown session id', async () => {
    await postEvent(
      eventFactory.sessionStart({
        session_id: 'S-KNOWN',
        accounts: [{ account_id: 'A-1', customer_id: 'C-1', balance: 1000 }],
      }),
    ).expect(200);

    const unknown = await postEvent(
      eventFactory.transfer({ session_id: 'S-UNKNOWN', seq: 2, amount: 100 }),
    );
    expect(unknown.status).toBe(400);
    expect(unknown.body).toEqual({ error: 'UNKNOWN_SESSION' });
  });
});
