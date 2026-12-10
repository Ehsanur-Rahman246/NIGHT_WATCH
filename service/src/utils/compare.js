
const DECISION_RANK = Object.freeze({
  APPROVE: 1,
  HOLD: 2,
  DECLINE: 3,
});

/**
 * Deterministic string comparison using code-point order.
 */
export function compareCodePoint(a, b) {
  const left = String(a);
  const right = String(b);

  if (left < right) return -1;
  if (left > right) return 1;

  return 0;
}

/**
 * Sort rules by ascending priority, then ascending ID.
 */
export function compareRules(a, b) {
  const priorityDifference = a.priority - b.priority;

  if (priorityDifference !== 0) {
    return priorityDifference;
  }

  return compareCodePoint(a.id, b.id);
}

/**
 * Return the strictness rank of a decision.
 * DECLINE > HOLD > APPROVE.
 */
export function getDecisionRank(decision) {
  return DECISION_RANK[decision] ?? 0;
}

/**
 * Compare two decisions by strictness.
 */
export function compareDecisions(a, b) {
  return getDecisionRank(a) - getDecisionRank(b);
}

/**
 * Return the strictest decision from a list.
 */
export function getStrictestDecision(decisions) {
  if (!Array.isArray(decisions) || decisions.length === 0) {
    return "APPROVE";
  }

  return decisions.reduce((strictest, current) => {
    return compareDecisions(current, strictest) > 0
      ? current
      : strictest;
  }, "APPROVE");
}
