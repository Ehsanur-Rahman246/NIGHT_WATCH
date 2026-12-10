// service/src/constants/decisions.js
// Owner: Member 2 (banking pipeline)

export const DECISIONS = Object.freeze({
  APPROVE: 'APPROVE',
  HOLD: 'HOLD',
  DECLINE: 'DECLINE',
  ACK: 'ACK',
});

// Higher number wins when several rules match: DECLINE > HOLD > APPROVE
export const DECISION_SEVERITY = Object.freeze({
  [DECISIONS.APPROVE]: 1,
  [DECISIONS.HOLD]: 2,
  [DECISIONS.DECLINE]: 3,
});

// Money coming in: always credited, rules never run
export const MONEY_IN_TYPES = Object.freeze(['SALARY_CREDIT', 'REMITTANCE_IN']);

// Money going out: runs the full decision pipeline
export const MONEY_OUT_TYPES = Object.freeze([
  'TRANSFER',
  'MFS_CASHOUT',
  'CARD_TXN',
  'BILL_PAY',
]);

export const VERDICTS = Object.freeze({
  FRAUD: 'FRAUD',
  LEGIT: 'LEGIT',
});

export const ACTION_TYPES = Object.freeze({
  FREEZE: 'FREEZE',
});

export const INTERNAL_RAIL = 'INTERNAL';

export const isMoneyIn = (type) => MONEY_IN_TYPES.includes(type);
export const isMoneyOut = (type) => MONEY_OUT_TYPES.includes(type);
export const isMoneyEvent = (type) => isMoneyIn(type) || isMoneyOut(type);