export const EVENT_TYPES = Object.freeze([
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

export const EVENT_TYPE_SET = new Set(EVENT_TYPES);

export const MONEY_IN_TYPES = Object.freeze(['SALARY_CREDIT', 'REMITTANCE_IN']);
export const MONEY_OUT_TYPES = Object.freeze(['TRANSFER', 'MFS_CASHOUT', 'CARD_TXN', 'BILL_PAY']);

export const MONEY_IN_SET = new Set(MONEY_IN_TYPES);
export const MONEY_OUT_SET = new Set(MONEY_OUT_TYPES);

export const RULES_EVENT_TYPES = Object.freeze(['SESSION_START', 'RULES_UPDATE']);

export function isMoneyIn(type) {
  return MONEY_IN_SET.has(type);
}

export function isMoneyOut(type) {
  return MONEY_OUT_SET.has(type);
}

export function isMoneyEvent(type) {
  return MONEY_IN_SET.has(type) || MONEY_OUT_SET.has(type);
}

export function isKnownEventType(type) {
  return EVENT_TYPE_SET.has(type);
}
