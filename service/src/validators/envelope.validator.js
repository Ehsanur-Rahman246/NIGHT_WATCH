import { isKnownEventType } from '../constants/eventTypes.js';

const TIMESTAMP_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})\+06:00$/;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export const ENUMS = Object.freeze({
  segment: new Set(['STUDENT', 'SALARIED', 'BUSINESS', 'ELDERLY', 'EXPAT_FAMILY', 'GENERAL']),
  ageBand: new Set(['18-25', '26-35', '36-45', '46-59', '60+']),
  rail: new Set(['NPSB', 'BEFTN', 'RTGS', 'INTERNAL']),
  entryMode: new Set(['ONLINE', 'POS']),
  verdict: new Set(['FRAUD', 'LEGIT']),
  decision: new Set(['APPROVE', 'HOLD', 'DECLINE']),
  reason: new Set([
    'ACCOUNT_TAKEOVER',
    'MULE_ACTIVITY',
    'SOCIAL_ENGINEERING_SCAM',
    'CARD_TESTING',
    'DORMANT_REACTIVATION',
    'NONE',
  ]),
});

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isMissing(value) {
  return value === undefined || value === null;
}

export function isString(value) {
  return typeof value === 'string';
}

export function isBoolean(value) {
  return typeof value === 'boolean';
}

export function isInteger(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

export function isPositiveInteger(value) {
  return isInteger(value) && value > 0;
}

export function isNonNegativeInteger(value) {
  return isInteger(value) && value >= 0;
}

export function isValidTimestamp(value) {
  if (typeof value !== 'string') return false;
  const match = TIMESTAMP_PATTERN.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);

  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  if (hour > 23 || minute > 59 || second > 59) return false;

  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    date.getUTCHours() === hour &&
    date.getUTCMinutes() === minute &&
    date.getUTCSeconds() === second
  );
}

export function isValidDate(value) {
  if (typeof value !== 'string') return false;
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return false;

  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function validateEnvelope(body) {
  if (!isPlainObject(body)) {
    return { error: 'MALFORMED_JSON' };
  }

  if (isMissing(body.session_id)) return { error: 'MISSING_FIELD' };
  if (!isString(body.session_id)) return { error: 'INVALID_FIELD' };

  if (isMissing(body.seq)) return { error: 'MISSING_FIELD' };
  if (!isPositiveInteger(body.seq)) return { error: 'INVALID_FIELD' };

  if (isMissing(body.type)) return { error: 'MISSING_FIELD' };
  if (!isString(body.type)) return { error: 'INVALID_FIELD' };
  if (!isKnownEventType(body.type)) return { error: 'UNKNOWN_TYPE' };

  if (isMissing(body.ts)) return { error: 'MISSING_FIELD' };
  if (!isValidTimestamp(body.ts)) return { error: 'INVALID_FIELD' };

  if (isMissing(body.received_at)) return { error: 'MISSING_FIELD' };
  if (!isValidTimestamp(body.received_at)) return { error: 'INVALID_FIELD' };

  return { ev: body };
}
