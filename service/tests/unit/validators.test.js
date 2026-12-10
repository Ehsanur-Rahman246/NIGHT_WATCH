import { describe, it, expect } from 'vitest';
import {
  validateEvent,
  validateAccountReferences,
} from '../../src/validators/event.validator.js';
import { parseRawBody } from '../../src/services/event.service.js';

const TS = '2026-12-10T22:30:00+06:00';
const CUSTOMER = {
  id: 'C-1',
  segment: 'SALARIED',
  age_band: '26-35',
  account_age_days: 1460,
  last_active_days: 1,
  avg_monthly_out: 30000,
  home_geo: 'Rajshahi',
};

function envelope(type, extra = {}) {
  return {
    session_id: 'S-1',
    seq: 1,
    type,
    ts: TS,
    received_at: TS,
    ...extra,
  };
}

function rules() {
  return {
    version: 'R-1',
    default: { decision: 'APPROVE', reason: 'NONE' },
    rules: [
      { id: 'R-1', priority: 10, enabled: true, text: 'approve it with no fraud reason and keep checking the rest' },
    ],
  };
}

function validEvents() {
  return {
    ANALYST_VERDICT: envelope('ANALYST_VERDICT', { ref_seq: 2, verdict: 'FRAUD' }),
    BENEFICIARY_ADD: envelope('BENEFICIARY_ADD', {
      customer: CUSTOMER,
      beneficiary: { account_id: 'X-2', bank: 'EB', name: 'New Payee' },
    }),
    BILL_PAY: envelope('BILL_PAY', {
      customer: CUSTOMER,
      account_id: 'A-1',
      amount: 500,
      biller_category: 'ELECTRICITY',
    }),
    CARD_TXN: envelope('CARD_TXN', {
      customer: CUSTOMER,
      account_id: 'A-1',
      amount: 700,
      card_id: 'CARD-1',
      merchant: { id: 'M-1', category: 'GROCERY', country: 'BD' },
      entry_mode: 'ONLINE',
    }),
    DEVICE_CHANGE: envelope('DEVICE_CHANGE', {
      customer: CUSTOMER,
      old_device_id: 'D-1',
      new_device_id: 'D-2',
    }),
    LOGIN: envelope('LOGIN', {
      customer: CUSTOMER,
      device_id: 'D-1',
      geo: 'Dhaka',
      success: false,
    }),
    MFS_CASHOUT: envelope('MFS_CASHOUT', {
      customer: CUSTOMER,
      account_id: 'A-1',
      amount: 300,
      agent_id: 'AG-1',
      geo: 'Dhaka',
      memo: 'cash',
    }),
    PASSWORD_RESET: envelope('PASSWORD_RESET', {
      customer: CUSTOMER,
      device_id: 'D-1',
      method: 'SMS_OTP',
    }),
    REMITTANCE_IN: envelope('REMITTANCE_IN', {
      customer: CUSTOMER,
      account_id: 'A-1',
      amount: 900,
      source_country: 'UAE',
    }),
    RULES_UPDATE: envelope('RULES_UPDATE', { rules: rules() }),
    SALARY_CREDIT: envelope('SALARY_CREDIT', {
      customer: CUSTOMER,
      account_id: 'A-1',
      amount: 1000,
      source: 'EMPLOYER',
    }),
    SESSION_END: envelope('SESSION_END'),
    SESSION_START: envelope('SESSION_START', {
      config: {
        night_start: TS,
        night_end: '2026-12-11T04:00:00+06:00',
        hold_capacity_per_hour: 5,
        gap_timeout_ms: 1500,
        accounts: [{ account_id: 'A-1', customer_id: 'C-1', balance: 80000 }],
        rules: rules(),
      },
    }),
    SIM_SWAP: envelope('SIM_SWAP', { customer: CUSTOMER }),
    TRANSFER: envelope('TRANSFER', {
      customer: CUSTOMER,
      account_id: 'A-1',
      amount: 15000,
      rail: 'NPSB',
      device_id: 'D-1',
      geo: 'Dhaka',
      counterparty: {
        account_id: 'X-771',
        bank: 'Eastern Bank',
        name: 'Rakib Traders',
        first_seen: null,
      },
      memo: 'rent',
    }),
  };
}

describe('validateEvent', () => {
  it('accepts all 15 official event types', () => {
    const events = validEvents();
    expect(Object.keys(events)).toHaveLength(15);
    for (const [type, event] of Object.entries(events)) {
      const result = validateEvent(event);
      expect(result.error, `${type} should be valid`).toBeUndefined();
      expect(result.ev.type).toBe(type);
    }
  });

  it('ignores unknown extra fields', () => {
    const event = validEvents().LOGIN;
    event.extra = { anything: true };
    event.customer.unknown = 'ignored';
    expect(validateEvent(event).error).toBeUndefined();
  });

  it('accepts an absent or null optional memo', () => {
    const transfer = validEvents().TRANSFER;
    delete transfer.memo;
    expect(validateEvent(transfer).error).toBeUndefined();
    transfer.memo = null;
    expect(validateEvent(transfer).error).toBeUndefined();
  });

  it('returns MISSING_FIELD for missing or null required fields', () => {
    const missingAmount = validEvents().TRANSFER;
    delete missingAmount.amount;
    expect(validateEvent(missingAmount).error).toBe('MISSING_FIELD');

    const nullCustomer = validEvents().LOGIN;
    nullCustomer.customer = null;
    expect(validateEvent(nullCustomer).error).toBe('MISSING_FIELD');

    const missingFirstSeen = validEvents().TRANSFER;
    delete missingFirstSeen.counterparty.first_seen;
    expect(validateEvent(missingFirstSeen).error).toBe('MISSING_FIELD');
  });

  it('returns INVALID_FIELD for wrong types and impossible values', () => {
    const zeroAmount = validEvents().TRANSFER;
    zeroAmount.amount = 0;
    expect(validateEvent(zeroAmount).error).toBe('INVALID_FIELD');

    const decimalAmount = validEvents().TRANSFER;
    decimalAmount.amount = 10.5;
    expect(validateEvent(decimalAmount).error).toBe('INVALID_FIELD');

    const badRail = validEvents().TRANSFER;
    badRail.rail = 'SWIFT';
    expect(validateEvent(badRail).error).toBe('INVALID_FIELD');

    const badTimestamp = validEvents().LOGIN;
    badTimestamp.ts = '2026-12-10 22:30:00';
    expect(validateEvent(badTimestamp).error).toBe('INVALID_FIELD');

    const badSuccess = validEvents().LOGIN;
    badSuccess.success = 'false';
    expect(validateEvent(badSuccess).error).toBe('INVALID_FIELD');

    const badMemo = validEvents().TRANSFER;
    badMemo.memo = 42;
    expect(validateEvent(badMemo).error).toBe('INVALID_FIELD');

    const badDate = validEvents().TRANSFER;
    badDate.counterparty.first_seen = '2026-02-30';
    expect(validateEvent(badDate).error).toBe('INVALID_FIELD');
  });

  it('returns UNKNOWN_TYPE for an unsupported type', () => {
    const event = validEvents().LOGIN;
    event.type = 'WITHDRAWAL';
    expect(validateEvent(event).error).toBe('UNKNOWN_TYPE');
  });
});

describe('validateAccountReferences', () => {
  const session = {
    accounts: new Map([
      ['A-1', { account_id: 'A-1' }],
      ['A-2', { account_id: 'A-2' }],
    ]),
    config: {
      accounts: [
        { account_id: 'A-1', customer_id: 'C-1', balance: 1000 },
        { account_id: 'A-2', customer_id: 'C-2', balance: 1000 },
      ],
    },
  };

  it('accepts known accounts', () => {
    const ev = validEvents().TRANSFER;
    expect(validateAccountReferences(ev, session)).toBeNull();
  });

  it('rejects unknown source accounts', () => {
    const ev = validEvents().TRANSFER;
    ev.account_id = 'A-999';
    expect(validateAccountReferences(ev, session)).toBe('UNKNOWN_ACCOUNT');
  });

  it('rejects unknown INTERNAL counterparty accounts', () => {
    const ev = validEvents().TRANSFER;
    ev.rail = 'INTERNAL';
    ev.counterparty.account_id = 'A-999';
    expect(validateAccountReferences(ev, session)).toBe('UNKNOWN_ACCOUNT');
  });

  it('accepts known INTERNAL counterparty accounts', () => {
    const ev = validEvents().TRANSFER;
    ev.rail = 'INTERNAL';
    ev.counterparty.account_id = 'A-2';
    expect(validateAccountReferences(ev, session)).toBeNull();
  });

  it('does not check accounts for non-money events', () => {
    expect(validateAccountReferences(validEvents().LOGIN, session)).toBeNull();
  });
});

describe('parseRawBody', () => {
  it('flags malformed JSON and non-object JSON', () => {
    expect(parseRawBody('{not json').error).toBe('MALFORMED_JSON');
    expect(parseRawBody('[]').error).toBe('MALFORMED_JSON');
    expect(parseRawBody('null').error).toBe('MALFORMED_JSON');
    expect(parseRawBody('').error).toBe('MALFORMED_JSON');
  });

  it('accepts a JSON object', () => {
    expect(parseRawBody('{"a":1}').body).toEqual({ a: 1 });
  });
});
