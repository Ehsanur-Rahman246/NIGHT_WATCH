// service/src/engine/evaluator/operatorEvaluator.js
// Owner: Member 3 (rule language & compiler)
//
// Strict operator semantics per Night Watch Rule Language §1.4:
// - Only `is_missing` can be true when fact is null/undefined.
// - All other operators return false on null/undefined or type mismatch (including neq, not_in).
// - Booleans are never numbers; strings are case-sensitive (except contains_any NFC + lowercase).

const isPresent = (v) => v !== null && v !== undefined;
const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);
const normContains = (s) => s.normalize('NFC').toLowerCase();

/** Evaluate a single leaf comparison: factVal <op> targetVal. */
export function evaluateOperator(factVal, op, targetVal) {
  if (op === 'is_missing') {
    return !isPresent(factVal);
  }

  // Every other operator is false when the fact is missing or null (including neq, not_in).
  if (!isPresent(factVal)) {
    return false;
  }

  switch (op) {
    case 'eq':
      return isPresent(targetVal) && typeof factVal === typeof targetVal && factVal === targetVal;

    case 'neq':
      // Type mismatch must evaluate to false per Rule Language §1.4.
      return isPresent(targetVal) && typeof factVal === typeof targetVal && factVal !== targetVal;

    case 'gt':
      return isFiniteNumber(factVal) && isFiniteNumber(targetVal) && factVal > targetVal;

    case 'gte':
      return isFiniteNumber(factVal) && isFiniteNumber(targetVal) && factVal >= targetVal;

    case 'lt':
      return isFiniteNumber(factVal) && isFiniteNumber(targetVal) && factVal < targetVal;

    case 'lte':
      return isFiniteNumber(factVal) && isFiniteNumber(targetVal) && factVal <= targetVal;

    case 'in':
      if (!Array.isArray(targetVal)) return false;
      return targetVal.some(
        (item) => isPresent(item) && typeof item === typeof factVal && item === factVal,
      );

    case 'not_in':
      if (!Array.isArray(targetVal)) return false;
      return !targetVal.some(
        (item) => isPresent(item) && typeof item === typeof factVal && item === factVal,
      );

    case 'contains_any': {
      if (typeof factVal !== 'string' || !Array.isArray(targetVal) || targetVal.length === 0) {
        return false;
      }
      const haystack = normContains(factVal);
      return targetVal.some(
        (needle) => typeof needle === 'string' && haystack.includes(normContains(needle)),
      );
    }

    default:
      return false;
  }
}
