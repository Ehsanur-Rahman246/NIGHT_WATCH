// service/src/engine/facts/featureRegistry.js
// Owner: Member 2 (banking pipeline)
//
// One entry per f.* keyword (Rule Language §2). Data only; the maths is in
// featureCalculator.js.
//
//   kind            count | sum | max | distinct | last | since
//   types           event types that count
//   key             path that must equal the current event's value
//   window          minutes, inclusive; null = the whole night
//   includeCurrent  the current event also counts if it qualifies
//   field           what is summed / maxed / collected / returned
//   filter          extra condition on a counted event

const OUT = ['TRANSFER', 'MFS_CASHOUT', 'CARD_TXN', 'BILL_PAY'];
const TRANSFER = ['TRANSFER'];
const CASHOUT = ['MFS_CASHOUT'];
const CARD = ['CARD_TXN'];
const LOGIN = ['LOGIN'];

const ACCOUNT = 'account_id';
const CUSTOMER = 'customer.id';
const CARD_ID = 'card_id';
const DEVICE = 'device_id';
const PAYEE = 'counterparty.account_id';

const failedLogin = (e) => e.success === false;
const goodLogin = (e) => e.success === true;
const bigAmount = (e) => e.amount >= 10000;
const smallAmount = (e) => e.amount <= 100;
const newPayee = (e) => (e.counterparty?.first_seen ?? null) === null;

const make = (kind) => (types, key, window, options = {}) =>
  Object.freeze({
    kind,
    types,
    key,
    window,
    includeCurrent: false,
    filter: null,
    field: null,
    ...options,
  });

const count = make('count');
const sum = make('sum');
const max = make('max');
const distinct = make('distinct');
const last = make('last');
const since = make('since');

const entries = [
  // Cards
  ['f.card_cnt_5m', count(CARD, CARD_ID, 5)],
  ['f.card_count_10m', count(CARD, CARD_ID, 10)],
  ['f.card_txn_15m', count(CARD, CARD_ID, 15)],
  ['f.card_30m', count(CARD, CARD_ID, 30)],
  ['f.small_card_10m', count(CARD, CARD_ID, 10, { filter: smallAmount })],
  ['f.card_max_30m', max(CARD, CARD_ID, 30, { field: 'amount' })],
  ['f.card_max_120m', max(CARD, CARD_ID, 120, { field: 'amount', includeCurrent: true })],

  // MFS cash-outs and bills
  ['f.cashouts_10m', count(CASHOUT, ACCOUNT, 10)],
  ['f.cash_count_60m', count(CASHOUT, CUSTOMER, 60)],
  ['f.cash_max_45m', max(CASHOUT, ACCOUNT, 45, { field: 'amount' })],
  ['f.agents_90m', distinct(CASHOUT, ACCOUNT, 90, { field: 'agent_id', includeCurrent: true })],
  ['f.bills_20m', count(['BILL_PAY'], ACCOUNT, 20)],

  // Payee account (mule patterns)
  ['f.senders_15m', distinct(TRANSFER, PAYEE, 15, { field: ACCOUNT, includeCurrent: true })],
  ['f.cp_senders_30m', distinct(TRANSFER, PAYEE, 30, { field: ACCOUNT, includeCurrent: true })],
  ['f.senders_to_cp_60m', distinct(TRANSFER, PAYEE, 60, { field: ACCOUNT, includeCurrent: true })],
  ['f.payers_60m', distinct(TRANSFER, PAYEE, 60, { field: ACCOUNT })],

  // Devices and logins
  ['f.dev_big_60m', count(['TRANSFER', 'MFS_CASHOUT'], DEVICE, 60, { filter: bigAmount })],
  ['f.dev_fail_30m', count(LOGIN, DEVICE, 30, { filter: failedLogin })],
  ['f.dev_people_60m', distinct(['LOGIN', 'TRANSFER'], DEVICE, 60, { field: CUSTOMER })],
  ['f.devices_60m', distinct(LOGIN, CUSTOMER, 60, { field: DEVICE })],
  ['f.failed_25m', count(LOGIN, CUSTOMER, 25, { filter: failedLogin })],
  ...[20, 30, 45, 60].map((n) => [
    `f.failed_logins_${n}m`,
    count(LOGIN, CUSTOMER, n, { filter: failedLogin }),
  ]),

  // Latest value
  ['f.last_memo', last(TRANSFER, ACCOUNT, null, { field: 'memo' })],
  ['f.last_out_memo', last(['TRANSFER', 'MFS_CASHOUT'], ACCOUNT, null, { field: 'memo' })],
  ['f.last_reset_method', last(['PASSWORD_RESET'], CUSTOMER, null, { field: 'method' })],
  ['f.new_device', last(['DEVICE_CHANGE'], CUSTOMER, null, { field: 'new_device_id' })],

  // Minutes since
  ['f.mins_since_device_change', since(['DEVICE_CHANGE'], CUSTOMER, null)],
  ['f.mins_since_fail', since(LOGIN, CUSTOMER, null, { filter: failedLogin })],
  ['f.mins_since_login', since(LOGIN, CUSTOMER, null, { filter: goodLogin })],
  ['f.mins_since_out', since(OUT, ACCOUNT, null)],
  ['f.mins_since_reset', since(['PASSWORD_RESET'], CUSTOMER, null)],
  ['f.mins_since_sim_swap', since(['SIM_SWAP'], CUSTOMER, null)],

  // Outgoing money
  ['f.out_cnt_60m', count(OUT, ACCOUNT, 60)],
  ...[10, 15, 20, 25, 30].map((n) => [`f.out_count_${n}m`, count(OUT, ACCOUNT, n)]),
  ...[15, 30, 60, 90].map((n) => [`f.out_sum_${n}m`, sum(OUT, ACCOUNT, n, { field: 'amount' })]),
  ['f.out_sum_30m_inc', sum(OUT, ACCOUNT, 30, { field: 'amount', includeCurrent: true })],
  ['f.out_new_sum_90m', sum(TRANSFER, ACCOUNT, 90, { field: 'amount', filter: newPayee })],
  ['f.tr_max_60m', max(TRANSFER, ACCOUNT, 60, { field: 'amount' })],
  ['f.cust_amt_60m', sum(['TRANSFER', 'LOGIN'], CUSTOMER, 60, { field: 'amount' })], // ADDED (was missing)
];

export const FEATURE_REGISTRY = new Map(entries);

export const FEATURE_NAMES = Object.freeze([...FEATURE_REGISTRY.keys()]);