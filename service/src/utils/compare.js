// service/src/utils/compare.js
// Owner: Member 3 (rule language & compiler)

export const normalizeNfcLower = (value) => String(value).normalize('NFC').toLowerCase();

export function compareCodePoints(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function strictSameTypeEqual(a, b) {
  return a !== null && a !== undefined && b !== null && b !== undefined && typeof a === typeof b && a === b;
}
