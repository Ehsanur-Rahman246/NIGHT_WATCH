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

function startRequest(event) {
  return postEvent(event);
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

describe('sequencing', () => {
  it('buffers out-of-order events and processes them in seq order', async () => {
    await startRequest(eventFactory.sessionStart({ session_id: 'S-OOO' })).expect(200);

    const seq3 = startRequest(
      eventFactory.login({ session_id: 'S-OOO', seq: 3, device_id: 'D-3' }),
    ).then((response) => response);
    await delay(30);

    const seq2Response = await startRequest(
      eventFactory.login({ session_id: 'S-OOO', seq: 2, device_id: 'D-2' }),
    );
    const seq3Response = await seq3;

    expect(seq2Response.status).toBe(200);
    expect(seq3Response.status).toBe(200);
    expect(seq2Response.body).toEqual(ACK);
    expect(seq3Response.body).toEqual(ACK);
  });

  it('gives up on a missing seq after the gap timeout and makes it STALE later', async () => {
    await startRequest(
      eventFactory.sessionStart({ session_id: 'S-GAP', gap_timeout_ms: 80 }),
    ).expect(200);

    await startRequest(
      eventFactory.login({ session_id: 'S-GAP', seq: 2, device_id: 'D-2' }),
    ).expect(200);

    const seq4Response = await startRequest(
      eventFactory.login({ session_id: 'S-GAP', seq: 4, device_id: 'D-4' }),
    );
    expect(seq4Response.status).toBe(200);

    const lateSeq3 = await startRequest(
      eventFactory.login({ session_id: 'S-GAP', seq: 3, device_id: 'D-3' }),
    );
    expect(lateSeq3.status).toBe(409);
    expect(lateSeq3.body).toEqual({ error: 'STALE_SEQ' });
  });

  it('returns 409 STALE_SEQ for a skipped seq that was never stored', async () => {
    await startRequest(
      eventFactory.sessionStart({ session_id: 'S-STALE', gap_timeout_ms: 20 }),
    ).expect(200);

    await startRequest(
      eventFactory.login({ session_id: 'S-STALE', seq: 3, device_id: 'D-3' }),
    ).expect(200);

    const stale = await startRequest(
      eventFactory.login({ session_id: 'S-STALE', seq: 2, device_id: 'D-2' }),
    );
    expect(stale.status).toBe(409);
    expect(stale.body).toEqual({ error: 'STALE_SEQ' });
  });

  it('returns the same pending response when a buffered event is duplicated', async () => {
    await startRequest(
      eventFactory.sessionStart({ session_id: 'S-BUFDUP', gap_timeout_ms: 120 }),
    ).expect(200);

    const firstSeq3 = startRequest(
      eventFactory.login({ session_id: 'S-BUFDUP', seq: 3, device_id: 'D-3' }),
    ).then((response) => response);
    const secondSeq3 = startRequest(
      eventFactory.login({ session_id: 'S-BUFDUP', seq: 3, device_id: 'D-3' }),
    ).then((response) => response);

    await delay(30);
    await startRequest(
      eventFactory.login({ session_id: 'S-BUFDUP', seq: 2, device_id: 'D-2' }),
    ).expect(200);

    const [first, second] = await Promise.all([firstSeq3, secondSeq3]);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.body).toEqual(second.body);
  });

  it('returns PAYLOAD_MISMATCH for a buffered seq with different bytes', async () => {
    await startRequest(
      eventFactory.sessionStart({ session_id: 'S-BUFMISMATCH', gap_timeout_ms: 500 }),
    ).expect(200);

    const ahead = startRequest(
      eventFactory.login({ session_id: 'S-BUFMISMATCH', seq: 3, device_id: 'D-3' }),
    ).then((response) => response);
    await delay(20);

    const conflicting = await startRequest(
      eventFactory.login({ session_id: 'S-BUFMISMATCH', seq: 3, device_id: 'D-DIFFERENT' }),
    );
    expect(conflicting.status).toBe(409);
    expect(conflicting.body).toEqual({ error: 'PAYLOAD_MISMATCH' });

    await startRequest(
      eventFactory.login({ session_id: 'S-BUFMISMATCH', seq: 2, device_id: 'D-2' }),
    ).expect(200);
    await ahead;
  });
});
