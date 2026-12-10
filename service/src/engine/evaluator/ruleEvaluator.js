// service/src/engine/evaluator/ruleEvaluator.js
// Owner: Member 3 (rule language & compiler)
//
// Evaluates enabled rules in ascending priority order (tie-break: ascending code-point id),
// combines matching outcomes by severity (DECLINE > HOLD > APPROVE), and collects
// response `facts` for all enabled rules.

import { DECISIONS, DECISION_SEVERITY } from '../../constants/decisions.js';
import { REASON_CODES } from '../../constants/reasonCodes.js';
import { evaluateCondition } from './conditionEvaluator.js';
import { computeResponseFacts } from './factResolver.js';

/** Sort by ascending priority, breaking ties by ascending UTF-16/code-point id order. */
function compareRules(a, b) {
  if (a.priority !== b.priority) return a.priority - b.priority;
  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  return 0;
}

/**
 * Evaluate the live ruleset for a money-out event.
 * Returns { decision, reasonCodes, matchedRules, freeze, facts }.
 */
export function evaluateRules(event, ruleset, state) {
  const factCache = new Map();
  const facts = computeResponseFacts(event, ruleset, state, factCache);

  const enabledRules = (ruleset?.rules ?? [])
    .filter((r) => r && r.enabled === true)
    .slice()
    .sort(compareRules);

  const matchedRules = [];
  const matchedOutcomes = [];

  for (const rule of enabledRules) {
    if (evaluateCondition(rule.when, event, state, factCache)) {
      matchedRules.push(rule.id);
      matchedOutcomes.push({
        decision: rule.then.decision,
        reason: rule.then.reason,
        freeze: rule.then.freeze === true,
      });
      if (rule.stop === true) break;
    }
  }

  if (matchedOutcomes.length === 0) {
    const defDecision = ruleset?.default?.decision ?? DECISIONS.APPROVE;
    const defReason = ruleset?.default?.reason ?? REASON_CODES.NONE;
    return {
      decision: defDecision,
      reasonCodes: [defReason],
      matchedRules: [],
      freeze: false,
      facts,
    };
  }

  let winningDecision = matchedOutcomes[0].decision;
  for (const outcome of matchedOutcomes) {
    if (DECISION_SEVERITY[outcome.decision] > DECISION_SEVERITY[winningDecision]) {
      winningDecision = outcome.decision;
    }
  }

  const reasonCodes = [];
  const seenReasons = new Set();
  for (const outcome of matchedOutcomes) {
    if (outcome.decision !== winningDecision) continue;
    if (outcome.reason && outcome.reason !== REASON_CODES.NONE && !seenReasons.has(outcome.reason)) {
      seenReasons.add(outcome.reason);
      reasonCodes.push(outcome.reason);
    }
  }
  if (reasonCodes.length === 0) {
    reasonCodes.push(REASON_CODES.NONE);
  }

  const freeze =
    winningDecision === DECISIONS.DECLINE &&
    matchedOutcomes.some((o) => o.decision === DECISIONS.DECLINE && o.freeze);

  return {
    decision: winningDecision,
    reasonCodes,
    matchedRules,
    freeze,
    facts,
  };
}
