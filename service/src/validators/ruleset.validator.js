// service/src/validators/ruleset.validator.js
// Owner: Member 3 (rule language & compiler)

import { DECISIONS } from '../constants/decisions.js';
import { REASON_CODES } from '../constants/reasonCodes.js';

const VALID_DECISIONS = new Set([DECISIONS.APPROVE, DECISIONS.HOLD, DECISIONS.DECLINE]);
const VALID_REASONS = new Set([
  REASON_CODES.ACCOUNT_TAKEOVER,
  REASON_CODES.MULE_ACTIVITY,
  REASON_CODES.SOCIAL_ENGINEERING_SCAM,
  REASON_CODES.CARD_TESTING,
  REASON_CODES.DORMANT_REACTIVATION,
  REASON_CODES.NONE,
]);

export function validateRulesetShape(ruleset) {
  if (!ruleset || typeof ruleset !== 'object' || Array.isArray(ruleset)) {
    return { error: 'INVALID_FIELD' };
  }
  if (typeof ruleset.version !== 'string') {
    return { error: 'INVALID_FIELD' };
  }
  if (!ruleset.default || typeof ruleset.default !== 'object') {
    return { error: 'INVALID_FIELD' };
  }
  if (!VALID_DECISIONS.has(ruleset.default.decision) || !VALID_REASONS.has(ruleset.default.reason)) {
    return { error: 'INVALID_FIELD' };
  }
  if (!Array.isArray(ruleset.rules)) {
    return { error: 'INVALID_FIELD' };
  }
  for (const rule of ruleset.rules) {
    if (
      !rule ||
      typeof rule !== 'object' ||
      typeof rule.id !== 'string' ||
      !Number.isInteger(rule.priority) ||
      typeof rule.enabled !== 'boolean' ||
      typeof rule.text !== 'string'
    ) {
      return { error: 'INVALID_FIELD' };
    }
  }
  return { ruleset };
}
