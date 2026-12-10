const env = require('../config/env');
const { withLock } = require('../state/lock.store');
const {
  getSession,
  createSessionFromStart,
  markSessionEnded,
} = require('./session.service');
const {
  getBuffered,
  setBuffered,
  deleteBuffered,
  bufferedSeqs,
  bufferedCount,
  clearBuffer,
} = require('../state/eventBuffer.store');
const { getStoredResponse, storeResponse } = require('./idempotency.service');
const { buildAckResponse, buildErrorResponse } = require('../utils/responseFactory');
const { isMoneyEvent } = require('../constants/eventTypes');
const { resetSessionState } = require('../state/sessionState.store');
const { resetEventBuffers } = require('../state/eventBuffer.store');
const { resetLocks } = require('../state/lock.store');

function errorPair(code) {
  const status = code === 'PAYLOAD_MISMATCH' || code === 'STALE_SEQ' ? 409 : 400;
  return [status, buildErrorResponse(code)];
}

function settleCompile(compilePromise) {
  if (!compilePromise) {
    return Promise.resolve({ ok: false, ruleset: null, errors: ['NO_COMPILER'] });
  }
  if (typeof compilePromise.then !== 'function') {
    return Promise.resolve(compilePromise);
  }
  return compilePromise.catch((error) => ({
    ok: false,
    ruleset: null,
    errors: [error && error.message ? error.message : String(error)],
  }));
}

function makeCompiledResult(rawRuleset, compiled) {
  if (compiled && compiled.ok && compiled.ruleset) {
    const ruleset = compiled.ruleset;
    return {
      ...compiled,
      version: ruleset.version,
      default: ruleset.default,
      rules: ruleset.rules,
    };
  }

  const fallbackRuleset = {
    version: rawRuleset && rawRuleset.version,
    default: rawRuleset && rawRuleset.default,
    rules: [],
  };

  return {
    ok: false,
    ruleset: fallbackRuleset,
    version: fallbackRuleset.version,
    default: fallbackRuleset.default,
    rules: [],
    errors: (compiled && compiled.errors) || ['COMPILATION_FAILED'],
  };
}

function installRuleset(session, rawRuleset, compiled) {
  const result = makeCompiledResult(rawRuleset, compiled);
  session.rawRuleset = rawRuleset || null;
  session.compiledResult = result;
  session.ruleset = result.ruleset;
  return result;
}

async function evaluateEvent(session, ev, compiled) {
  switch (ev.type) {
    case 'SESSION_START': {
      const result = installRuleset(session, ev.config && ev.config.rules, compiled);
      if (!result.ok) return [422, buildErrorResponse('COMPILATION_FAILED')];
      return [200, buildAckResponse()];
    }

    case 'RULES_UPDATE': {
      if (!compiled || !compiled.ok) {
        return [422, buildErrorResponse('COMPILATION_FAILED')];
      }
      installRuleset(session, ev.rules, compiled);
      return [200, buildAckResponse()];
    }

    case 'SESSION_END': {
      markSessionEnded(session);
      return [200, buildAckResponse()];
    }

    default: {
      const decisionService = require('./decision.service');
      if (typeof decisionService.processEventInSequence === 'function') {
        const result = await decisionService.processEventInSequence(
          session,
          ev,
          session.compiledResult
        );
        if (Array.isArray(result) && result.length === 2) {
          return result;
        }
        if (result && typeof result === 'object') {
          return [200, result];
        }
        return [500, { error: 'INTERNAL_ERROR' }];
      }

      if (!isMoneyEvent(ev.type)) {
        return [200, buildAckResponse()];
      }

      return [500, { error: 'INTERNAL_ERROR' }];
    }
  }
}

function persistSnapshot(session, ev, hash, status, body) {
  setImmediate(() => {
    try {
      const { saveSession } = require('../repositories/session.repository');
      const { saveEvent } = require('../repositories/event.repository');
      const { saveAccounts } = require('../repositories/account.repository');
      const { saveHolds } = require('../repositories/hold.repository');
      const { saveRuleset } = require('../repositories/ruleset.repository');

      saveSession(session).catch(() => {});
      saveEvent(session.session_id, ev, hash, status, body).catch(() => {});
      saveAccounts(session.session_id, session.accounts).catch(() => {});
      saveHolds(session.session_id, session.openHolds).catch(() => {});

      if (typeof saveEvent === 'function' && ev.type === 'SESSION_START') {
        saveRuleset(session.session_id, session.rawRuleset, session.compiledResult, true).catch(
          () => {}
        );
      }
      if (ev.type === 'RULES_UPDATE' && session.compiledResult && session.compiledResult.ok) {
        saveRuleset(session.session_id, session.rawRuleset, session.compiledResult, true).catch(
          () => {}
        );
      }
    } catch (error) {
      // Persistence is best effort and must never affect the HTTP response.
    }
  });
}

async function processNow(session, ev, hash, compiled) {
  let status;
  let body;

  try {
    [status, body] = await evaluateEvent(session, ev, compiled);
  } catch (error) {
    console.error(`[decide] failed to process ${ev.type} seq ${ev.seq}:`, error);
    status = 500;
    body = { error: 'INTERNAL_ERROR' };
  }

  storeResponse(session, ev.seq, hash, status, body);
  if (ev.seq >= session.nextExpectedSeq) {
    session.nextExpectedSeq = ev.seq + 1;
  }
  session.lastActivityAt = Date.now();

  persistSnapshot(session, ev, hash, status, body);
  return [status, body];
}

async function drainContiguous(session) {
  for (;;) {
    const seq = session.nextExpectedSeq;
    const entry = getBuffered(session.session_id, seq);
    if (!entry) break;

    deleteBuffered(session.session_id, seq);
    const compiled = await settleCompile(entry.compilePromise);
    const result = await processNow(session, entry.ev, entry.hash, compiled);
    entry.resolve(result);
  }
}

async function processAndDrain(session, ev, hash, compilePromise) {
  if (session.gapTimer) {
    clearTimeout(session.gapTimer);
    session.gapTimer = null;
  }

  const compiled = await settleCompile(compilePromise);
  const result = await processNow(session, ev, hash, compiled);
  await drainContiguous(session);

  if (bufferedCount(session.session_id) > 0) {
    scheduleGapTimer(session);
  }

  return result;
}

function scheduleGapTimer(session) {
  if (session.gapTimer) return;

  const configured = session.config && session.config.gap_timeout_ms;
  const timeout = Number.isFinite(configured) ? configured : env.defaultGapTimeoutMs;

  session.gapTimer = setTimeout(() => {
    session.gapTimer = null;
    withLock(session.session_id, () => flushBuffered(session)).catch((error) => {
      console.error('[sequencing] gap flush failed:', error);
    });
  }, timeout);

  if (typeof session.gapTimer.unref === 'function') {
    session.gapTimer.unref();
  }
}

async function flushBuffered(session) {
  const sequences = bufferedSeqs(session.session_id);
  if (sequences.length === 0) return;

  for (const seq of sequences) {
    const entry = getBuffered(session.session_id, seq);
    if (!entry) continue;
    deleteBuffered(session.session_id, seq);

    if (seq < session.nextExpectedSeq) {
      entry.resolve(errorPair('STALE_SEQ'));
      continue;
    }

    session.nextExpectedSeq = seq;
    session.skipToSeq = Math.max(session.skipToSeq || 0, seq);

    const compiled = await settleCompile(entry.compilePromise);
    const result = await processNow(session, entry.ev, entry.hash, compiled);
    entry.resolve(result);
  }

  if (bufferedCount(session.session_id) > 0) {
    scheduleGapTimer(session);
  }
}

function makeBufferedEntry(ev, hash, compilePromise) {
  let resolve;
  const promise = new Promise((resolver) => {
    resolve = resolver;
  });
  return { ev, hash, compilePromise, promise, resolve, timer: null };
}

async function handleSessionStart(ev, hash, compilePromise) {
  const session = createSessionFromStart(ev);
  const compiled = await settleCompile(compilePromise);
  const result = await processNow(session, ev, hash, compiled);
  return result;
}

async function receiveEvent(ev, hash, compilePromise = null) {
  const sessionId = ev.session_id;
  let pendingPromise = null;

  const outcome = await withLock(sessionId, async () => {
    let session = getSession(sessionId);

    if (!session) {
      if (ev.type !== 'SESSION_START') {
        return { result: errorPair('UNKNOWN_SESSION') };
      }
      const result = await handleSessionStart(ev, hash, compilePromise);
      return { result };
    }

    const stored = getStoredResponse(session, ev.seq);
    if (stored) {
      if (stored.hash === hash) {
        return { result: [stored.status, stored.body] };
      }
      return { result: errorPair('PAYLOAD_MISMATCH') };
    }

    const buffered = getBuffered(sessionId, ev.seq);
    if (buffered) {
      if (buffered.hash === hash) {
        return { pending: buffered.promise };
      }
      return { result: errorPair('PAYLOAD_MISMATCH') };
    }

    if (ev.seq < session.nextExpectedSeq) {
      return { result: errorPair('STALE_SEQ') };
    }

    if (ev.seq > session.nextExpectedSeq) {
      const entry = makeBufferedEntry(ev, hash, compilePromise);
      setBuffered(sessionId, ev.seq, entry);
      scheduleGapTimer(session);
      return { pending: entry.promise };
    }

    const result = await processAndDrain(session, ev, hash, compilePromise);
    return { result };
  });

  if (outcome.pending) {
    pendingPromise = outcome.pending;
    return pendingPromise;
  }

  return outcome.result;
}

function resetSequencingState() {
  resetEventBuffers();
  resetLocks();
  resetSessionState();
}

module.exports = {
  receiveEvent,
  resetSequencingState,
  flushBuffered,
  installRuleset,
};
