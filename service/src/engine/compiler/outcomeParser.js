// service/src/engine/compiler/outcomeParser.js
// Owner: Member 3 (rule language & compiler)
//
// Parses the rule's outcome (decision, reason, freeze) and stop flag per Rule Language §1.7.

import { DECISION_PHRASES, REASON_PHRASES, matchPlainEnum } from '../language/vocabulary.js';
import { DECISIONS } from '../../constants/decisions.js';
import { RuleCompilationError } from './compilerErrors.js';

/**
 * Parse `outcomeText` and `stopText` into:
 *   { then: { decision, reason, freeze }, stop }
 */
export function parseOutcome(outcomeText, stopText, ruleId = null) {
  const decision = matchPlainEnum(outcomeText, DECISION_PHRASES);
  if (!decision) {
    throw new RuleCompilationError(`Missing or invalid decision in outcome: "${outcomeText}"`, {
      ruleId,
      stage: 'outcome',
    });
  }

  const reason = matchPlainEnum(outcomeText, REASON_PHRASES);
  if (!reason) {
    throw new RuleCompilationError(`Missing or invalid reason in outcome: "${outcomeText}"`, {
      ruleId,
      stage: 'outcome',
    });
  }

  const freeze = /\bfreeze\s+the\s+account\b/i.test(outcomeText);
  if (freeze && decision !== DECISIONS.DECLINE) {
    throw new RuleCompilationError('Only DECLINE rules may freeze the account', {
      ruleId,
      stage: 'outcome',
    });
  }

  let stop = null;
  if (/\b(?:don't|do\s+not)\s+check\s+any\s+further\s+rules\b/i.test(stopText)) {
    stop = true;
  } else if (/\bkeep\s+checking\s+the\s+rest\b/i.test(stopText)) {
    stop = false;
  }

  if (stop === null) {
    throw new RuleCompilationError(`Missing or invalid stop clause: "${stopText}"`, {
      ruleId,
      stage: 'outcome',
    });
  }

  return {
    then: { decision, reason, freeze },
    stop,
  };
}
