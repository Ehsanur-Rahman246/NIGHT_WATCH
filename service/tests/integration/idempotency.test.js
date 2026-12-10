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

function moneyResponse(session, ev) {
  const account = session.accounts.get(ev.account_id);
  return {
    decision: 'APPROVE',
    reason_codes: ['NONE'],
    matched_rules: [],
    actions: [],
    balance_after: account.availableBalance,
    facts: {},
    explanation: 'approved',
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  resetSequencingState();
  decisionService.processEventInSequence.mockImplementation(async (session, ev) => [
    200,
    moneyResponse(session, ev),
  ]);
  rulesetService.compileAndPrepareRuleset.mockImplementation(async (raw) => ({
    ok: true,
    ruleset: { version: raw.version, default: raw.default, rules: [] },
    errors: [],
  }));
});

describe('idempotency', () => {
  it('replays the exact original response for a duplicate payload', async () => {
    await postEvent(eventFactory.sessionStart({ session_id: 'S-IDEM' })).expect(200);

    const transfer = eventFactory.transfer({ session_id: 'S-IDEM', seq: 2, amount: 1000 });
    const first = await postEvent(transfer);
    expect(first.status).toBe(200);
    expect(first.body.balance_after).toBe(100000);

    const duplicate = await postEvent(transfer);
    expect(duplicate.status).toBe(200);
    expect(duplicate.body).toEqual(first.body);
    expect(decisionService.processEventInSequence).toHaveBeenCalledTimes(1);
  });

  it('keeps the original answer even after a rules update', async () => {
    await postEvent(eventFactory.sessionStart({ session_id: 'S-IDEM-RULES' })).expect(200);

    const transfer = eventFactory.transfer({
      session_id: 'S-IDEM-RULES',
      seq: 2,
      amount: 700,
    });
    const first = await postEvent(transfer);
    expect(first.status).toBe(200);

    await postEvent(
      eventFactory.rulesUpdate({ session_id: 'S-IDEM-RULES', seq: 3 }),
    ).expect(200);

    const duplicate = await postEvent(transfer);
    expect(duplicate.status).toBe(200);
    expect(duplicate.body).toEqual(first.body);
    expect(decisionService.processEventInSequence).toHaveBeenCalledTimes(1);
  });

  it('returns PAYLOAD_MISMATCH for a different payload at a used seq', async () => {
    await postEvent(eventFactory.sessionStart({ session_id: 'S-IDEM-MISMATCH' })).expect(200);

    const first = await postEvent(
      eventFactory.transfer({ session_id: 'S-IDEM-MISMATCH', seq: 2, amount: 1000 }),
    );
    expect(first.status).toBe(200);

    const conflicting = await postEvent(
      eventFactory.transfer({ session_id: 'S-IDEM-MISMATCH', seq: 2, amount: 2000 }),
    );
    expect(conflicting.status).toBe(409);
    expect(conflicting.body).toEqual({ error: 'PAYLOAD_MISMATCH' });
    expect(decisionService.processEventInSequence).toHaveBeenCalledTimes(1);
  });
});
