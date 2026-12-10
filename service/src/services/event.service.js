const { validateEvent, validateAccountReferences } = require('../validators/event.validator');
const { getSession } = require('./session.service');
const { getStoredResponse } = require('./idempotency.service');
const { getBuffered } = require('../state/eventBuffer.store');
const { receiveEvent } = require('./sequencing.service');
const { stableHash } = require('../utils/stableHash');
const { buildErrorResponse } = require('../utils/responseFactory');
const env = require('../config/env');

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseRawBody(rawText) {
  if (isPlainObject(rawText)) {
    return { body: rawText };
  }

  let text = rawText;
  if (Buffer.isBuffer(text)) {
    text = text.toString('utf8');
  }

  if (typeof text !== 'string' || text.trim() === '') {
    return { error: 'MALFORMED_JSON' };
  }

  try {
    const parsed = JSON.parse(text);
    if (!isPlainObject(parsed)) {
      return { error: 'MALFORMED_JSON' };
    }
    return { body: parsed };
  } catch (error) {
    return { error: 'MALFORMED_JSON' };
  }
}

function compileRuleset(rawRuleset) {
  let rulesetService;
  try {
    rulesetService = require('./ruleset.service');
  } catch (error) {
    return Promise.resolve({ ok: false, ruleset: null, errors: [error.message] });
  }

  if (typeof rulesetService.compileAndPrepareRuleset !== 'function') {
    return Promise.resolve({ ok: false, ruleset: null, errors: ['NO_COMPILER'] });
  }

  try {
    const compilePromise = Promise.resolve(
      rulesetService.compileAndPrepareRuleset(rawRuleset)
    ).catch((error) => ({
      ok: false,
      ruleset: null,
      errors: [error && error.message ? error.message : String(error)],
    }));

    let timer;
    const timeoutPromise = new Promise((resolve) => {
      timer = setTimeout(
        () => resolve({ ok: false, ruleset: null, errors: ['COMPILE_TIMEOUT'] }),
        env.compileTimeoutMs
      );
      if (typeof timer.unref === 'function') timer.unref();
    });

    return Promise.race([compilePromise, timeoutPromise]).finally(() => clearTimeout(timer));
  } catch (error) {
    return Promise.resolve({
      ok: false,
      ruleset: null,
      errors: [error && error.message ? error.message : String(error)],
    });
  }
}

function earlyDuplicateCheck(body) {
  if (!isPlainObject(body)) return null;
  if (typeof body.session_id !== 'string') return null;
  if (typeof body.seq !== 'number' || !Number.isInteger(body.seq) || body.seq <= 0) return null;

  const session = getSession(body.session_id);
  if (!session) return null;

  const hash = stableHash(body);
  const stored = getStoredResponse(session, body.seq);
  if (stored) {
    if (stored.hash === hash) return [stored.status, stored.body];
    return [409, buildErrorResponse('PAYLOAD_MISMATCH')];
  }

  const buffered = getBuffered(body.session_id, body.seq);
  if (buffered) {
    if (buffered.hash === hash) return buffered.promise;
    return [409, buildErrorResponse('PAYLOAD_MISMATCH')];
  }

  return null;
}

async function handleEvent(rawText) {
  try {
    const parsed = parseRawBody(rawText);
    if (parsed.error) {
      return [400, buildErrorResponse(parsed.error)];
    }

    const early = earlyDuplicateCheck(parsed.body);
    if (early) return await early;

    const validation = validateEvent(parsed.body);
    if (validation.error) {
      return [400, buildErrorResponse(validation.error)];
    }

    const ev = validation.ev;
    const session = getSession(ev.session_id);

    if (!session && ev.type !== 'SESSION_START') {
      return [400, buildErrorResponse('UNKNOWN_SESSION')];
    }

    if (session) {
      const accountError = validateAccountReferences(ev, session);
      if (accountError) {
        return [400, buildErrorResponse(accountError)];
      }
    }

    let compilePromise = null;
    if (ev.type === 'SESSION_START') {
      compilePromise = compileRuleset(ev.config.rules);
    } else if (ev.type === 'RULES_UPDATE') {
      compilePromise = compileRuleset(ev.rules);
    }

    const hash = stableHash(ev);
    return await receiveEvent(ev, hash, compilePromise);
  } catch (error) {
    console.error('[decide] unexpected failure:', error);
    return [500, buildErrorResponse('INTERNAL_ERROR')];
  }
}

module.exports = {
  handleEvent,
  parseRawBody,
  compileRuleset,
};
