const { statusForError } = require('../constants/errorCodes');

function buildAckResponse() {
  return {
    decision: 'ACK',
    reason_codes: ['NONE'],
    matched_rules: [],
    actions: [],
  };
}

function buildErrorResponse(code) {
  return { error: code };
}

function normalizeMoneyArguments(args) {
  const first = args[0];
  if (first && typeof first === 'object' && !Array.isArray(first)) {
    return {
      decision: first.decision,
      reasonCodes: first.reasonCodes ?? first.reason_codes,
      matchedRules: first.matchedRules ?? first.matched_rules,
      actions: first.actions,
      balanceAfter: first.balanceAfter ?? first.balance_after,
      facts: first.facts,
      explanation: first.explanation,
    };
  }

  const [decision, reasonCodes, matchedRules, actions, balanceAfter, facts, explanation] = args;
  return { decision, reasonCodes, matchedRules, actions, balanceAfter, facts, explanation };
}

function buildMoneyResponse(...args) {
  const {
    decision,
    reasonCodes,
    matchedRules,
    actions,
    balanceAfter,
    facts,
    explanation,
  } = normalizeMoneyArguments(args);

  const response = {
    decision,
    reason_codes: Array.isArray(reasonCodes) && reasonCodes.length > 0 ? reasonCodes : ['NONE'],
    matched_rules: Array.isArray(matchedRules) ? matchedRules : [],
    actions: Array.isArray(actions) ? actions : [],
  };

  if (balanceAfter !== undefined) {
    response.balance_after = balanceAfter;
  }
  if (facts !== undefined && facts !== null) {
    response.facts = facts;
  }
  if (typeof explanation === 'string') {
    response.explanation = explanation;
  }

  return response;
}

function errorResponsePair(code) {
  return [statusForError(code), buildErrorResponse(code)];
}

module.exports = {
  buildAckResponse,
  buildErrorResponse,
  buildMoneyResponse,
  errorResponsePair,
};
