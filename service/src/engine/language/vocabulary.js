// service/src/engine/language/vocabulary.js
// Owner: Member 3 (rule language & compiler)
//
// Plain-English vocabulary mappings for enums, outcomes, and numbers (Rule Language §1.7 & §2).

export const DECISION_PHRASES = Object.freeze([
  { re: /\bdecline(?:\s+it)?\b/i, value: 'DECLINE' },
  { re: /\bhold(?:\s+it)?(?:\s+for\s+(?:the\s+)?analysts)?\b/i, value: 'HOLD' },
  { re: /\bapprove(?:\s+it)?\b/i, value: 'APPROVE' },
]);

export const REASON_PHRASES = Object.freeze([
  { re: /\bas\s+(?:an\s+)?account\s+takeover\b/i, value: 'ACCOUNT_TAKEOVER' },
  { re: /\bas\s+(?:a\s+)?mule\s+activity\b/i, value: 'MULE_ACTIVITY' },
  { re: /\bas\s+(?:a\s+)?social\s+engineering\s+scam\b/i, value: 'SOCIAL_ENGINEERING_SCAM' },
  { re: /\bas\s+(?:a\s+)?card\s+testing\b/i, value: 'CARD_TESTING' },
  { re: /\bas\s+(?:a\s+)?dormant\s+reactivation\b/i, value: 'DORMANT_REACTIVATION' },
  { re: /\b(?:with\s+no\s+fraud\s+reason|as\s+none)\b/i, value: 'NONE' },
]);

export const EVENT_TYPE_PLAIN = Object.freeze([
  { re: /\bincoming\s+remittances?\b/i, value: 'REMITTANCE_IN' },
  { re: /\bsalary\s+credits?\b/i, value: 'SALARY_CREDIT' },
  { re: /\banalyst\s+verdicts?\b/i, value: 'ANALYST_VERDICT' },
  { re: /\bbeneficiary\s+adds?\b/i, value: 'BENEFICIARY_ADD' },
  { re: /\bpassword\s+resets?\b/i, value: 'PASSWORD_RESET' },
  { re: /\bdevice\s+changes?\b/i, value: 'DEVICE_CHANGE' },
  { re: /\bsim\s+swaps?\b/i, value: 'SIM_SWAP' },
  { re: /\bmfs\s+cash-?outs?\b/i, value: 'MFS_CASHOUT' },
  { re: /\bcard\s+payments?\b/i, value: 'CARD_TXN' },
  { re: /\bbill\s+payments?\b/i, value: 'BILL_PAY' },
  { re: /\btransfers?\b/i, value: 'TRANSFER' },
  { re: /\blogins?\b/i, value: 'LOGIN' },
]);

export const RAIL_VALUES = Object.freeze(['NPSB', 'BEFTN', 'RTGS', 'INTERNAL']);

export const SEGMENT_SYNONYMS = Object.freeze([
  { re: /\bexpat\s*family\b|\bexpat_family\b/i, value: 'EXPAT_FAMILY' },
  { re: /\bstudents?\b/i, value: 'STUDENT' },
  { re: /\bsalaried\b/i, value: 'SALARIED' },
  { re: /\bbusiness(?:es)?\b/i, value: 'BUSINESS' },
  { re: /\belderly\b/i, value: 'ELDERLY' },
  { re: /\bgeneral\b/i, value: 'GENERAL' },
]);

export const AGE_BAND_SYNONYMS = Object.freeze([
  { re: /\baged?\s+60\s+or\s+(?:more|older|above)\b|\b60\+\b/i, value: '60+' },
  { re: /\b46\s*[-–to]+\s*59\b/i, value: '46-59' },
  { re: /\b36\s*[-–to]+\s*45\b/i, value: '36-45' },
  { re: /\b26\s*[-–to]+\s*35\b/i, value: '26-35' },
  { re: /\b18\s*[-–to]+\s*25\b/i, value: '18-25' },
]);

export const ENTRY_MODE_SYNONYMS = Object.freeze([
  { re: /\bonline\b/i, value: 'ONLINE' },
  { re: /\b(?:pos|point\s+of\s+sale)\b/i, value: 'POS' },
]);

export const VERDICT_SYNONYMS = Object.freeze([
  { re: /\bfraud\b/i, value: 'FRAUD' },
  { re: /\blegit(?:imate)?\b/i, value: 'LEGIT' },
]);

export const WORD_NUMBERS = Object.freeze({
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
});

/** Parse an integer count from digits or small English count words ("three things"). */
export function parseCountWord(token) {
  if (/^\d+$/.test(token)) return Number(token);
  return WORD_NUMBERS[token.toLowerCase()] ?? null;
}

/** Map a plain enum phrase to its exact uppercase enum string, or null if unmatched. */
export function matchPlainEnum(text, table) {
  for (const entry of table) {
    if (entry.re.test(text)) return entry.value;
  }
  return null;
}
