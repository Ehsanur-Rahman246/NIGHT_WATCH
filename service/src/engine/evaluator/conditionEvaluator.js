// service/src/engine/evaluator/conditionEvaluator.js
// Owner: Member 3 (rule language & compiler)

import { resolveFact } from './factResolver.js';
import { evaluateOperator } from './operatorEvaluator.js';

/**
 * Evaluate a compiled condition AST node to a strict boolean.
 * Uses `factCache` when supplied so each fact is computed at most once per event.
 */
export function evaluateCondition(node, event, state, factCache = new Map()) {
  if (!node || typeof node !== 'object') return false;

  if ('all' in node) {
    return Array.isArray(node.all)
      ? node.all.every((child) => evaluateCondition(child, event, state, factCache))
      : false;
  }

  if ('any' in node) {
    return Array.isArray(node.any)
      ? node.any.some((child) => evaluateCondition(child, event, state, factCache))
      : false;
  }

  if ('not' in node) {
    return !evaluateCondition(node.not, event, state, factCache);
  }

  if (typeof node.fact !== 'string') return false;

  let factVal;
  if (factCache.has(node.fact)) {
    factVal = factCache.get(node.fact);
  } else {
    factVal = resolveFact(node.fact, event, state);
    factCache.set(node.fact, factVal);
  }

  return evaluateOperator(factVal, node.op, node.value);
}
