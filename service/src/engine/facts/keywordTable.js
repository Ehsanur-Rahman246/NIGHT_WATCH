// service/src/engine/facts/keywordTable.js
// Owner: Member 3 (rule language & compiler)
//
// Authoritative catalog of every keyword defined in Night Watch Rule Language §2.
// Used by factResolver.js (to reject unknown keywords as undefined/missing) and
// by the rule compiler/validator.

import { BUILTIN_FACT_NAMES } from './builtinFacts.js';
import { FEATURE_NAMES, FEATURE_REGISTRY } from './featureRegistry.js';

export const EVENT_TYPE_KEYWORDS = Object.freeze([
  'LOGIN',
  'DEVICE_CHANGE',
  'SIM_SWAP',
  'PASSWORD_RESET',
  'BENEFICIARY_ADD',
  'TRANSFER',
  'MFS_CASHOUT',
  'CARD_TXN',
  'BILL_PAY',
  'SALARY_CREDIT',
  'REMITTANCE_IN',
  'ANALYST_VERDICT',
]);

/** Every event.<path> keyword and its JSON type from Rule Language §2. */
export const EVENT_FIELD_TYPES = Object.freeze({
  'event.type': 'string',
  'event.amount': 'integer',
  'event.account_id': 'string',
  'event.customer.id': 'string',
  'event.customer.segment': 'string',
  'event.customer.age_band': 'string',
  'event.customer.account_age_days': 'integer',
  'event.customer.last_active_days': 'integer',
  'event.customer.avg_monthly_out': 'integer',
  'event.customer.home_geo': 'string',
  'event.geo': 'string',
  'event.device_id': 'string',
  'event.rail': 'string',
  'event.memo': 'string',
  'event.counterparty.account_id': 'string',
  'event.counterparty.bank': 'string',
  'event.counterparty.name': 'string',
  'event.counterparty.first_seen': 'string',
  'event.agent_id': 'string',
  'event.card_id': 'string',
  'event.merchant.id': 'string',
  'event.merchant.category': 'string',
  'event.merchant.country': 'string',
  'event.entry_mode': 'string',
  'event.biller_category': 'string',
  'event.source': 'string',
  'event.source_country': 'string',
  'event.success': 'boolean',
  'event.old_device_id': 'string',
  'event.new_device_id': 'string',
  'event.method': 'string',
  'event.beneficiary.account_id': 'string',
  'event.beneficiary.bank': 'string',
  'event.beneficiary.name': 'string',
  'event.ref_seq': 'integer',
  'event.verdict': 'string',
});

export const EVENT_FIELD_NAMES = Object.freeze(Object.keys(EVENT_FIELD_TYPES));

export const BUILTIN_FACT_TYPES = Object.freeze({
  'account.balance': 'integer',
  'txn.hour': 'integer',
  'txn.geo_is_home': 'boolean',
  'txn.amount_pct_of_monthly_avg': 'integer',
  'counterparty.is_new': 'boolean',
  'counterparty.first_seen_days': 'integer',
  'counterparty.confirmed_fraud': 'boolean',
  'counterparty.mins_since_beneficiary_add': 'integer',
});

const featureTypeMap = {};
for (const [name, def] of FEATURE_REGISTRY.entries()) {
  featureTypeMap[name] = def.kind === 'last' ? 'string' : 'integer';
}
export const FEATURE_TYPES = Object.freeze(featureTypeMap);

export const EVENT_FIELD_SET = new Set(EVENT_FIELD_NAMES);
export const BUILTIN_FACT_SET = new Set(BUILTIN_FACT_NAMES);
export const FEATURE_SET = new Set(FEATURE_NAMES);

export const ALL_FACT_KEYWORDS = new Set([
  ...EVENT_FIELD_NAMES,
  ...BUILTIN_FACT_NAMES,
  ...FEATURE_NAMES,
]);

/** Fact kind: 'event' | 'builtin' | 'feature' | null */
export function getFactKind(keyword) {
  if (EVENT_FIELD_SET.has(keyword)) return 'event';
  if (BUILTIN_FACT_SET.has(keyword)) return 'builtin';
  if (FEATURE_SET.has(keyword)) return 'feature';
  return null;
}

/** Expected JSON type ('string' | 'integer' | 'boolean' | null) for a table keyword. */
export function getFactType(keyword) {
  return (
    EVENT_FIELD_TYPES[keyword] ??
    BUILTIN_FACT_TYPES[keyword] ??
    FEATURE_TYPES[keyword] ??
    null
  );
}

/** True iff the keyword belongs in response `facts` (built-ins + f.* only, never event.*). */
export function isResponseTrackedFact(keyword) {
  return BUILTIN_FACT_SET.has(keyword) || FEATURE_SET.has(keyword);
}
