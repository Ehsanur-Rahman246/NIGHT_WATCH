// service/src/engine/evaluator/factResolver.js
// Owner: Member 3 (rule language & compiler)
//
// Resolves event.*, built-in facts, and f.* features for a single event.
// Unknown keywords return undefined (treated as missing by operators and omitted from `facts`).

import { resolveEventFact } from '../facts/eventFacts.js';
import { resolveBuiltinFact } from '../facts/builtinFacts.js';
import { resolveFeature } from '../facts/featureCalculator.js';
import {
  BUILTIN_FACT_SET,
  EVENT_FIELD_SET,
  FEATURE_SET,
  isResponseTrackedFact,
} from '../facts/keywordTable.js';
import { getHistory } from '../../state/history.store.js';

/**
 * Resolve any fact keyword for the current event.
 * Returns:
 *   value     when present
 *   null      when it is a valid keyword but missing on this event
 *   undefined when the keyword is not defined in the keyword table
 */
export function resolveFact(keyword, event, state) {
  if (typeof keyword !== 'string') return undefined;

  if (EVENT_FIELD_SET.has(keyword)) {
    return resolveEventFact(keyword, event);
  }
  if (BUILTIN_FACT_SET.has(keyword)) {
    return resolveBuiltinFact(keyword, event, state);
  }
  if (FEATURE_SET.has(keyword)) {
    const history = state ? getHistory(state) : [];
    return resolveFeature(keyword, event, history);
  }
  return undefined;
}

/** Walk a condition AST and collect all referenced fact keywords into `out`. */
export function collectConditionFacts(node, out = new Set()) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node.all)) {
    for (const child of node.all) collectConditionFacts(child, out);
  } else if (Array.isArray(node.any)) {
    for (const child of node.any) collectConditionFacts(child, out);
  } else if (node.not) {
    collectConditionFacts(node.not, out);
  } else if (typeof node.fact === 'string') {
    out.add(node.fact);
  }
  return out;
}

/**
 * Compute the response `facts` object for all enabled rules in the live ruleset
 * (including rules after a `stop` rule), keeping only built-ins and f.* features.
 * Populates `cache` (if provided) so rule evaluation reuses the computed values.
 */
export function computeResponseFacts(event, ruleset, state, cache = new Map()) {
  const referenced = new Set();
  for (const rule of ruleset?.rules ?? []) {
    if (rule && rule.enabled === true) {
      collectConditionFacts(rule.when, referenced);
    }
  }

  const facts = {};
  for (const keyword of referenced) {
    if (!isResponseTrackedFact(keyword)) continue;

    let value;
    if (cache.has(keyword)) {
      value = cache.get(keyword);
    } else {
      value = resolveFact(keyword, event, state);
      cache.set(keyword, value);
    }
    facts[keyword] = value === undefined ? null : value;
  }

  return facts;
}
