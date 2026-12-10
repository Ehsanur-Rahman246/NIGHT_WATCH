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

const ACK = {
  decision: 'ACK',
  reason_codes: ['NONE'],
  matched_rules: [],
  actions: [],
};

function postEvent(event) {
  return request(app)
    .post('/decide')
    .set('Content-Type', 'application/json')
    .send(JSON.stringify(event));
}

function postRaw(raw) {
  return request(app).post('/decide').set('Content-Type', 'application/json').send(raw);
}

beforeEach(() => {
  vi.clearAllMocks();
  resetSequencingState();
  decisionService.processEventInSequence.mockImplementation(async () => [200, ACK]);
  rulesetService.compileAndPrepareRuleset.mockImplementation(async (raw) => ({
    ok: true,
    ruleset: { version: raw.version, default: raw.default, rules: [] },
    errors: [],
  }));
});

describe('POST /decide validation', () => {
  it('returns MALFORMED_JSON for invalid JSON', async () => {
    const response = await postRaw('{not-json');
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'MALFORMED_JSON' });
  });

  it('returns MALFORMED_JSON for a non-object body', async () => {
    const response = await postRaw('[1,2,3]');
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'MALFORMED_JSON' });
  });

  it('returns MISSING_FIELD without consuming seq', async () => {
    const start = eventFactory.sessionStart({ session_id: 'S-VALIDATION' });
    await postEvent(start).expect(200);

    const transfer = eventFactory.transfer({ session_id: 'S-VALIDATION', seq: 2 });
    delete transfer.amount;

    const badResponse = await postEvent(transfer);
    expect(badResponse.status).toBe(400);
    expect(badResponse.body).toEqual({ error: 'MISSING_FIELD' });

    const fixed = eventFactory.transfer({ session_id: 'S-VALIDATION', seq: 2 });
    const goodResponse = await postEvent(fixed);
    expect(goodResponse.status).toBe(200);
  });

  it('returns INVALID_FIELD for impossible values', async () => {
    const start = eventFactory.sessionStart({ session_id: 'S-INVALID' });
    await postEvent(start).expect(200);

    const transfer = eventFactory.transfer({ session_id: 'S-INVALID', seq: 2, amount: 0 });
    const response = await postEvent(transfer);
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'INVALID_FIELD' });
  });

  it('returns UNKNOWN_TYPE', async () => {
    const start = eventFactory.sessionStart({ session_id: 'S-TYPE' });
    await postEvent(start).expect(200);

    const event = eventFactory.login({ session_id: 'S-TYPE', seq: 2 });
    event.type = 'WITHDRAWAL';
    const response = await postEvent(event);
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'UNKNOWN_TYPE' });
  });

  it('returns UNKNOWN_SESSION when SESSION_START has not arrived', async () => {
    const event = eventFactory.login({ session_id: 'S-MISSING', seq: 2 });
    const response = await postEvent(event);
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'UNKNOWN_SESSION' });
  });

  it('returns UNKNOWN_ACCOUNT for an account outside config.accounts', async () => {
    const start = eventFactory.sessionStart({ session_id: 'S-ACCOUNT' });
    await postEvent(start).expect(200);

    const transfer = eventFactory.transfer({
      session_id: 'S-ACCOUNT',
      seq: 2,
      account_id: 'A-999',
    });
    const response = await postEvent(transfer);
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'UNKNOWN_ACCOUNT' });
  });

  it('returns UNKNOWN_ACCOUNT for an unknown INTERNAL counterparty', async () => {
    const start = eventFactory.sessionStart({ session_id: 'S-INTERNAL' });
    await postEvent(start).expect(200);

    const transfer = eventFactory.transfer({
      session_id: 'S-INTERNAL',
      seq: 2,
      rail: 'INTERNAL',
      counterparty: {
        account_id: 'A-999',
        bank: 'Byte City Bank',
        name: 'Payee',
        first_seen: null,
      },
    });
    const response = await postEvent(transfer);
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'UNKNOWN_ACCOUNT' });
  });
});

describe('POST /decide accepted events', () => {
  it('ACKs a valid SESSION_START and compiles its ruleset on arrival', async () => {
    const start = eventFactory.sessionStart({ session_id: 'S-START' });
    const response = await postEvent(start);

    expect(response.status).toBe(200);
    expect(response.body).toEqual(ACK);
    expect(rulesetService.compileAndPrepareRuleset).toHaveBeenCalledTimes(1);
    expect(decisionService.processEventInSequence).not.toHaveBeenCalled();
  });

  it('ACKs a non-money event through the banking processor', async () => {
    const start = eventFactory.sessionStart({ session_id: 'S-LOGIN' });
    await postEvent(start).expect(200);

    const response = await postEvent(eventFactory.login({ session_id: 'S-LOGIN', seq: 2 }));
    expect(response.status).toBe(200);
    expect(response.body).toEqual(ACK);
    expect(decisionService.processEventInSequence).toHaveBeenCalledTimes(1);
  });

  it('returns 422 COMPILATION_FAILED and keeps the night alive with an empty ruleset', async () => {
    rulesetService.compileAndPrepareRuleset.mockResolvedValue({
      ok: false,
      ruleset: null,
      errors: ['bad rule'],
    });

    const start = eventFactory.sessionStart({ session_id: 'S-422' });
    const response = await postEvent(start);
    expect(response.status).toBe(422);
    expect(response.body).toEqual({ error: 'COMPILATION_FAILED' });

    const later = await postEvent(eventFactory.login({ session_id: 'S-422', seq: 2 }));
    expect(later.status).toBe(200);
  });
});
