const EVENT_TYPES = Object.freeze([
  'ANALYST_VERDICT',
  'BENEFICIARY_ADD',
  'BILL_PAY',
  'CARD_TXN',
  'DEVICE_CHANGE',
  'LOGIN',
  'MFS_CASHOUT',
  'PASSWORD_RESET',
  'REMITTANCE_IN',
  'RULES_UPDATE',
  'SALARY_CREDIT',
  'SESSION_END',
  'SESSION_START',
  'SIM_SWAP',
  'TRANSFER',
]);

const EVENT_TYPE_SET = new Set(EVENT_TYPES);

const MONEY_IN_TYPES = Object.freeze(['SALARY_CREDIT', 'REMITTANCE_IN']);
const MONEY_OUT_TYPES = Object.freeze(['TRANSFER', 'MFS_CASHOUT', 'CARD_TXN', 'BILL_PAY']);

const MONEY_IN_SET = new Set(MONEY_IN_TYPES);
const MONEY_OUT_SET = new Set(MONEY_OUT_TYPES);

const RULES_EVENT_TYPES = Object.freeze(['SESSION_START', 'RULES_UPDATE']);

function isMoneyIn(type) {
  return MONEY_IN_SET.has(type);
}

function isMoneyOut(type) {
  return MONEY_OUT_SET.has(type);
}

function isMoneyEvent(type) {
  return MONEY_IN_SET.has(type) || MONEY_OUT_SET.has(type);
}

function isKnownEventType(type) {
  return EVENT_TYPE_SET.has(type);
}

module.exports = {
  EVENT_TYPES,
  EVENT_TYPE_SET,
  MONEY_IN_TYPES,
  MONEY_OUT_TYPES,
  MONEY_IN_SET,
  MONEY_OUT_SET,
  RULES_EVENT_TYPES,
  isMoneyIn,
  isMoneyOut,
  isMoneyEvent,
  isKnownEventType,
};
