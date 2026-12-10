const {
  ENUMS,
  isPlainObject,
  isMissing,
  isString,
  isBoolean,
  isPositiveInteger,
  isNonNegativeInteger,
  isValidDate,
  validateEnvelope,
} = require('./envelope.validator');
const { validateSessionStartConfig, validateRulesShape } = require('./sessionStart.validator');
const { isMoneyEvent } = require('../constants/eventTypes');

function requireString(parent, key) {
  const value = parent[key];
  if (isMissing(value)) return 'MISSING_FIELD';
  if (!isString(value)) return 'INVALID_FIELD';
  return null;
}

function requireEnum(parent, key, enumSet) {
  const value = parent[key];
  if (isMissing(value)) return 'MISSING_FIELD';
  if (!isString(value) || !enumSet.has(value)) return 'INVALID_FIELD';
  return null;
}

function requirePositiveInteger(parent, key) {
  const value = parent[key];
  if (isMissing(value)) return 'MISSING_FIELD';
  if (!isPositiveInteger(value)) return 'INVALID_FIELD';
  return null;
}

function requireNonNegativeInteger(parent, key) {
  const value = parent[key];
  if (isMissing(value)) return 'MISSING_FIELD';
  if (!isNonNegativeInteger(value)) return 'INVALID_FIELD';
  return null;
}

function requireBoolean(parent, key) {
  const value = parent[key];
  if (isMissing(value)) return 'MISSING_FIELD';
  if (!isBoolean(value)) return 'INVALID_FIELD';
  return null;
}

function validateOptionalMemo(ev) {
  if (!Object.prototype.hasOwnProperty.call(ev, 'memo')) return null;
  if (ev.memo === null) return null;
  if (!isString(ev.memo)) return 'INVALID_FIELD';
  return null;
}

function requireObject(parent, key) {
  const value = parent[key];
  if (isMissing(value)) return { error: 'MISSING_FIELD' };
  if (!isPlainObject(value)) return { error: 'INVALID_FIELD' };
  return { value };
}

function validateCustomer(customer) {
  if (!isPlainObject(customer)) return 'INVALID_FIELD';
  const fieldChecks = [
    requireString(customer, 'id'),
    requireEnum(customer, 'segment', ENUMS.segment),
    requireEnum(customer, 'age_band', ENUMS.ageBand),
    requireNonNegativeInteger(customer, 'account_age_days'),
    requireNonNegativeInteger(customer, 'last_active_days'),
    requireNonNegativeInteger(customer, 'avg_monthly_out'),
    requireString(customer, 'home_geo'),
  ];
  return fieldChecks.find(Boolean) || null;
}

function validateCustomerField(ev) {
  const result = requireObject(ev, 'customer');
  if (result.error) return result.error;
  return validateCustomer(result.value);
}

function validateCounterparty(counterparty) {
  if (!isPlainObject(counterparty)) return 'INVALID_FIELD';

  const accountError = requireString(counterparty, 'account_id');
  if (accountError) return accountError;
  const bankError = requireString(counterparty, 'bank');
  if (bankError) return bankError;
  const nameError = requireString(counterparty, 'name');
  if (nameError) return nameError;

  if (!Object.prototype.hasOwnProperty.call(counterparty, 'first_seen')) {
    return 'MISSING_FIELD';
  }
  if (counterparty.first_seen === null) return null;
  if (!isValidDate(counterparty.first_seen)) return 'INVALID_FIELD';
  return null;
}

function validateBeneficiary(beneficiary) {
  if (!isPlainObject(beneficiary)) return 'INVALID_FIELD';
  const fieldChecks = [
    requireString(beneficiary, 'account_id'),
    requireString(beneficiary, 'bank'),
    requireString(beneficiary, 'name'),
  ];
  return fieldChecks.find(Boolean) || null;
}

function validateMerchant(merchant) {
  if (!isPlainObject(merchant)) return 'INVALID_FIELD';
  const fieldChecks = [
    requireString(merchant, 'id'),
    requireString(merchant, 'category'),
    requireString(merchant, 'country'),
  ];
  return fieldChecks.find(Boolean) || null;
}

function validateNestedBlock(ev, key, validator) {
  const result = requireObject(ev, key);
  if (result.error) return result.error;
  return validator(result.value);
}

function validateEventByType(ev) {
  switch (ev.type) {
    case 'SESSION_START':
      return validateSessionStartConfig(ev);

    case 'RULES_UPDATE':
      return validateRulesShape(ev.rules);

    case 'SESSION_END':
      return null;

    case 'TRANSFER': {
      let error = validateCustomerField(ev);
      if (error) return error;
      error = requireString(ev, 'account_id');
      if (error) return error;
      error = requirePositiveInteger(ev, 'amount');
      if (error) return error;
      error = requireEnum(ev, 'rail', ENUMS.rail);
      if (error) return error;
      error = requireString(ev, 'device_id');
      if (error) return error;
      error = requireString(ev, 'geo');
      if (error) return error;
      error = validateNestedBlock(ev, 'counterparty', validateCounterparty);
      if (error) return error;
      return validateOptionalMemo(ev);
    }

    case 'MFS_CASHOUT': {
      let error = validateCustomerField(ev);
      if (error) return error;
      error = requireString(ev, 'account_id');
      if (error) return error;
      error = requirePositiveInteger(ev, 'amount');
      if (error) return error;
      error = requireString(ev, 'agent_id');
      if (error) return error;
      error = requireString(ev, 'geo');
      if (error) return error;
      return validateOptionalMemo(ev);
    }

    case 'CARD_TXN': {
      let error = validateCustomerField(ev);
      if (error) return error;
      error = requireString(ev, 'account_id');
      if (error) return error;
      error = requirePositiveInteger(ev, 'amount');
      if (error) return error;
      error = requireString(ev, 'card_id');
      if (error) return error;
      error = validateNestedBlock(ev, 'merchant', validateMerchant);
      if (error) return error;
      return requireEnum(ev, 'entry_mode', ENUMS.entryMode);
    }

    case 'BILL_PAY': {
      let error = validateCustomerField(ev);
      if (error) return error;
      error = requireString(ev, 'account_id');
      if (error) return error;
      error = requirePositiveInteger(ev, 'amount');
      if (error) return error;
      return requireString(ev, 'biller_category');
    }

    case 'SALARY_CREDIT': {
      let error = validateCustomerField(ev);
      if (error) return error;
      error = requireString(ev, 'account_id');
      if (error) return error;
      error = requirePositiveInteger(ev, 'amount');
      if (error) return error;
      return requireString(ev, 'source');
    }

    case 'REMITTANCE_IN': {
      let error = validateCustomerField(ev);
      if (error) return error;
      error = requireString(ev, 'account_id');
      if (error) return error;
      error = requirePositiveInteger(ev, 'amount');
      if (error) return error;
      return requireString(ev, 'source_country');
    }

    case 'LOGIN': {
      let error = validateCustomerField(ev);
      if (error) return error;
      error = requireString(ev, 'device_id');
      if (error) return error;
      error = requireString(ev, 'geo');
      if (error) return error;
      return requireBoolean(ev, 'success');
    }

    case 'SIM_SWAP':
      return validateCustomerField(ev);

    case 'DEVICE_CHANGE': {
      let error = validateCustomerField(ev);
      if (error) return error;
      error = requireString(ev, 'old_device_id');
      if (error) return error;
      return requireString(ev, 'new_device_id');
    }

    case 'PASSWORD_RESET': {
      let error = validateCustomerField(ev);
      if (error) return error;
      error = requireString(ev, 'device_id');
      if (error) return error;
      return requireString(ev, 'method');
    }

    case 'BENEFICIARY_ADD': {
      const error = validateCustomerField(ev);
      if (error) return error;
      return validateNestedBlock(ev, 'beneficiary', validateBeneficiary);
    }

    case 'ANALYST_VERDICT': {
      let error = requirePositiveInteger(ev, 'ref_seq');
      if (error) return error;
      return requireEnum(ev, 'verdict', ENUMS.verdict);
    }

    default:
      return 'UNKNOWN_TYPE';
  }
}

function validateEvent(body) {
  const envelopeResult = validateEnvelope(body);
  if (envelopeResult.error) return { error: envelopeResult.error };

  const ev = envelopeResult.ev;
  const typeError = validateEventByType(ev);
  if (typeError) return { error: typeError };

  return { ev };
}

function accountExists(session, accountId) {
  if (!session) return false;
  if (session.accounts && typeof session.accounts.has === 'function') {
    return session.accounts.has(accountId);
  }
  const accounts = (session.config && session.config.accounts) || [];
  return accounts.some((account) => account.account_id === accountId);
}

function validateAccountReferences(ev, session) {
  if (!isMoneyEvent(ev.type)) return null;
  if (!accountExists(session, ev.account_id)) return 'UNKNOWN_ACCOUNT';

  if (ev.type === 'TRANSFER' && ev.rail === 'INTERNAL') {
    if (!accountExists(session, ev.counterparty.account_id)) return 'UNKNOWN_ACCOUNT';
  }

  return null;
}

module.exports = {
  validateCustomer,
  validateCounterparty,
  validateBeneficiary,
  validateMerchant,
  validateEventByType,
  validateEvent,
  validateAccountReferences,
  accountExists,
};
