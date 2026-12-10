// service/src/engine/facts/builtinFacts.js
// Owner: Member 2 (banking pipeline)
//
// Must be called BEFORE the money effect is applied and BEFORE the current
// event is appended to history.

import { isMoneyOut } from '../../constants/decisions.js';
import { getAccount } from '../../state/ledger.store.js';
import { getHistory } from '../../state/history.store.js';
import { calendarDaysSince, dhakaHour, minutesBetween } from '../../utils/dateTime.js';

// Only these money-out types carry a geo (Problem Statement 7.3)
const GEO_TYPES = ['TRANSFER', 'MFS_CASHOUT'];

const moneyOutOnly = (compute) => (event, state) =>
  isMoneyOut(event.type) ? compute(event, state) : null;

const transferOnly = (compute) => (event, state) =>
  event.type === 'TRANSFER' ? compute(event, state) : null;

const minsSinceBeneficiaryAdd = (event, state) => {
  const history = getHistory(state);

  // History is in seq order, so the first match from the end is the latest
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const past = history[i];
    if (
      past.type === 'BENEFICIARY_ADD' &&
      past.customer.id === event.customer.id &&
      past.beneficiary.account_id === event.counterparty.account_id
    ) {
      return minutesBetween(past.ts, event.ts);
    }
  }
  return null;
};

const BUILTINS = new Map([
  [
    'account.balance',
    moneyOutOnly((event, state) => getAccount(state, event.account_id)?.availableBalance ?? null),
  ],
  ['txn.hour', moneyOutOnly((event) => dhakaHour(event.ts))],
  [
    'txn.geo_is_home',
    moneyOutOnly((event) =>
      GEO_TYPES.includes(event.type) ? event.geo === event.customer.home_geo : null,
    ),
  ],
  [
    'txn.amount_pct_of_monthly_avg',
    moneyOutOnly((event) =>
      Math.floor((event.amount * 100) / Math.max(1, event.customer.avg_monthly_out)),
    ),
  ],
  ['counterparty.is_new', transferOnly((event) => event.counterparty.first_seen === null)],
  [
    'counterparty.first_seen_days',
    transferOnly((event) =>
      event.counterparty.first_seen === null
        ? null
        : calendarDaysSince(event.ts, event.counterparty.first_seen),
    ),
  ],
  [
    'counterparty.confirmed_fraud',
    transferOnly(
      (event, state) =>
        state.confirmedFraudPayees?.has(event.counterparty.account_id) ?? false,
    ),
  ],
  ['counterparty.mins_since_beneficiary_add', transferOnly(minsSinceBeneficiaryAdd)],
]);

export const BUILTIN_FACT_NAMES = Object.freeze([...BUILTINS.keys()]);

/**
 * Returns the value,
 *         null      for a known fact with no value on this event,
 *         undefined for a keyword that is not a built-in.
 */
export const resolveBuiltinFact = (keyword, event, state) =>
  BUILTINS.has(keyword) ? BUILTINS.get(keyword)(event, state) : undefined;