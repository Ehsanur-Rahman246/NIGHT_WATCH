const {
  ENUMS,
  isPlainObject,
  isMissing,
  isString,
  isBoolean,
  isInteger,
  isNonNegativeInteger,
  isValidTimestamp,
} = require('./envelope.validator');

function validateRulesShape(rules) {
  if (isMissing(rules)) return 'MISSING_FIELD';
  if (!isPlainObject(rules)) return 'INVALID_FIELD';

  if (isMissing(rules.version)) return 'MISSING_FIELD';
  if (!isString(rules.version)) return 'INVALID_FIELD';

  if (isMissing(rules.default)) return 'MISSING_FIELD';
  if (!isPlainObject(rules.default)) return 'INVALID_FIELD';
  if (isMissing(rules.default.decision)) return 'MISSING_FIELD';
  if (!isString(rules.default.decision) || !ENUMS.decision.has(rules.default.decision)) {
    return 'INVALID_FIELD';
  }
  if (isMissing(rules.default.reason)) return 'MISSING_FIELD';
  if (!isString(rules.default.reason) || !ENUMS.reason.has(rules.default.reason)) {
    return 'INVALID_FIELD';
  }

  if (isMissing(rules.rules)) return 'MISSING_FIELD';
  if (!Array.isArray(rules.rules)) return 'INVALID_FIELD';

  for (const rule of rules.rules) {
    if (!isPlainObject(rule)) return 'INVALID_FIELD';
    if (isMissing(rule.id)) return 'MISSING_FIELD';
    if (!isString(rule.id)) return 'INVALID_FIELD';
    if (isMissing(rule.priority)) return 'MISSING_FIELD';
    if (!isInteger(rule.priority)) return 'INVALID_FIELD';
    if (isMissing(rule.enabled)) return 'MISSING_FIELD';
    if (!isBoolean(rule.enabled)) return 'INVALID_FIELD';
    if (isMissing(rule.text)) return 'MISSING_FIELD';
    if (!isString(rule.text)) return 'INVALID_FIELD';
  }

  return null;
}

function validateAccountConfig(account) {
  if (!isPlainObject(account)) return 'INVALID_FIELD';
  if (isMissing(account.account_id)) return 'MISSING_FIELD';
  if (!isString(account.account_id)) return 'INVALID_FIELD';
  if (isMissing(account.customer_id)) return 'MISSING_FIELD';
  if (!isString(account.customer_id)) return 'INVALID_FIELD';
  if (isMissing(account.balance)) return 'MISSING_FIELD';
  if (!isInteger(account.balance)) return 'INVALID_FIELD';
  return null;
}

function validateSessionStartConfig(ev) {
  if (isMissing(ev.config)) return 'MISSING_FIELD';
  if (!isPlainObject(ev.config)) return 'INVALID_FIELD';

  const config = ev.config;

  if (isMissing(config.night_start)) return 'MISSING_FIELD';
  if (!isValidTimestamp(config.night_start)) return 'INVALID_FIELD';

  if (isMissing(config.night_end)) return 'MISSING_FIELD';
  if (!isValidTimestamp(config.night_end)) return 'INVALID_FIELD';

  if (isMissing(config.hold_capacity_per_hour)) return 'MISSING_FIELD';
  if (!isNonNegativeInteger(config.hold_capacity_per_hour)) return 'INVALID_FIELD';

  if (isMissing(config.gap_timeout_ms)) return 'MISSING_FIELD';
  if (!isNonNegativeInteger(config.gap_timeout_ms)) return 'INVALID_FIELD';

  if (isMissing(config.accounts)) return 'MISSING_FIELD';
  if (!Array.isArray(config.accounts)) return 'INVALID_FIELD';
  for (const account of config.accounts) {
    const error = validateAccountConfig(account);
    if (error) return error;
  }

  return validateRulesShape(config.rules);
}

module.exports = {
  validateRulesShape,
  validateAccountConfig,
  validateSessionStartConfig,
};
