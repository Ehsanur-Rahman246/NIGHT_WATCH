// service/src/engine/language/grammar.js
// Owner: Member 3 (rule language & compiler)
//
// Validates compiled rule ASTs against Night Watch Rule Language §1.1-1.4.

import { DECISIONS } from '../../constants/decisions.js';
import { REASON_CODES } from '../../constants/reasonCodes.js';

export const VALID_OPERATORS = Object.freeze([
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'in',
  'not_in',
  'contains_any',
  'is_missing',
]);

const OP_SET = new Set(VALID_OPERATORS);
const RULE_DECISIONS = new Set([DECISIONS.APPROVE, DECISIONS.HOLD, DECISIONS.DECLINE]);
const RULE_REASONS = new Set([
  REASON_CODES.ACCOUNT_TAKEOVER,
  REASON_CODES.MULE_ACTIVITY,
  REASON_CODES.SOCIAL_ENGINEERING_SCAM,
  REASON_CODES.CARD_TESTING,
  REASON_CODES.DORMANT_REACTIVATION,
  REASON_CODES.NONE,
]);

export const MAX_AST_DEPTH = 5;

/**
 * Validate a condition AST node recursively.
 * Enforces valid shape, operators, and max nesting depth (5).
 */
export function validateConditionAst(node, depth = 1) {
  if (!node || typeof node !== 'object' || Array.isArray(node)) {
    return 'Condition node must be a plain object';
  }
  if (depth > MAX_AST_DEPTH) {
    return `Condition nesting exceeds max depth ${MAX_AST_DEPTH}`;
  }

  const keys = Object.keys(node);

  if ('all' in node) {
    if (keys.length !== 1 || !Array.isArray(node.all)) {
      return 'Invalid "all" condition node';
    }
    for (const child of node.all) {
      const err = validateConditionAst(child, depth + 1);
      if (err) return err;
    }
    return null;
  }

  if ('any' in node) {
    if (keys.length !== 1 || !Array.isArray(node.any)) {
      return 'Invalid "any" condition node';
    }
    for (const child of node.any) {
      const err = validateConditionAst(child, depth + 1);
      if (err) return err;
    }
    return null;
  }

  if ('not' in node) {
    if (keys.length !== 1) return 'Invalid "not" condition node';
    return validateConditionAst(node.not, depth + 1);
  }

  if (typeof node.fact !== 'string' || node.fact.length === 0) {
    return 'Leaf condition must have a non-empty string "fact"';
  }
  if (typeof node.op !== 'string' || !OP_SET.has(node.op)) {
    return `Unsupported operator "${node.op}"`;
  }

  if ((node.op === 'gt' || node.op === 'gte' || node.op === 'lt' || node.op === 'lte') &&
      (typeof node.value !== 'number' || !Number.isFinite(node.value))) {
    return `Operator "${node.op}" requires a numeric value`;
  }

  if ((node.op === 'in' || node.op === 'not_in') && !Array.isArray(node.value)) {
    return `Operator "${node.op}" requires an array value`;
  }

  if (node.op === 'contains_any') {
    if (!Array.isArray(node.value) || node.value.some((v) => typeof v !== 'string')) {
      return 'Operator "contains_any" requires an array of strings';
    }
  }

  return null;
}

/** Validate a compiled rule object. Returns null if valid, else an error string. */
export function validateCompiledRule(rule) {
  if (!rule || typeof rule !== 'object') return 'Compiled rule must be an object';
  if (typeof rule.id !== 'string' || rule.id.length === 0) return 'Missing rule id';
  if (!Number.isInteger(rule.priority)) return 'Rule priority must be an integer';
  if (typeof rule.enabled !== 'boolean') return 'Rule enabled must be a boolean';
  if (typeof rule.stop !== 'boolean') return 'Rule stop must be a boolean';

  if (!rule.then || typeof rule.then !== 'object') return 'Missing rule "then" outcome';
  if (!RULE_DECISIONS.has(rule.then.decision)) {
    return `Invalid decision "${rule.then.decision}"`;
  }
  if (!RULE_REASONS.has(rule.then.reason)) {
    return `Invalid reason "${rule.then.reason}"`;
  }
  if (rule.then.freeze !== undefined && typeof rule.then.freeze !== 'boolean') {
    return 'Rule then.freeze must be a boolean';
  }
  if (rule.then.freeze === true && rule.then.decision !== DECISIONS.DECLINE) {
    return 'Only DECLINE rules may freeze an account';
  }

  return validateConditionAst(rule.when, 1);
}
