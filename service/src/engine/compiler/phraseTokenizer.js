// service/src/engine/compiler/phraseTokenizer.js
// Owner: Member 3 (rule language & compiler)
//
// Splits a normalized (quote-masked) rule text into:
//   { conditionText, outcomeText, stopText }
// Supports both condition-first ("If ..., then ...") and outcome-first ("Decline ... when ...") phrasings.

import { RuleCompilationError } from './compilerErrors.js';

const STOP_CLAUSE_RE =
  /(?:^|[.;,]\s*)(?:(?:once|when|if)\s+(?:that|it)\s+matches[,\s]*|after\s+that[,\s]*|then[,\s]*)?(?:and\s+)?((?:don't|do\s+not)\s+check\s+any\s+further\s+rules|keep\s+checking\s+the\s+rest)\.?\s*$/i;

const INLINE_STOP_RE =
  /[,\s]*(?:and\s+)?((?:don't|do\s+not)\s+check\s+any\s+further\s+rules|keep\s+checking\s+the\s+rest)\b/i;

/** Find the index of the first regex match outside (...) parentheses. */
function findOutsideParens(text, re) {
  let depth = 0;
  let masked = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '(') depth += 1;
    else if (ch === ')' && depth > 0) depth -= 1;
    masked += depth > 0 ? ' ' : ch;
  }
  return re.exec(masked);
}

/** Find the LAST regex match outside (...) parentheses. */
function findLastOutsideParens(text, globalRe) {
  let depth = 0;
  let masked = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '(') depth += 1;
    else if (ch === ')' && depth > 0) depth -= 1;
    masked += depth > 0 ? ' ' : ch;
  }
  let lastMatch = null;
  let m;
  globalRe.lastIndex = 0;
  while ((m = globalRe.exec(masked)) !== null) {
    lastMatch = m;
  }
  return lastMatch;
}

/**
 * Tokenize normalized masked rule text into condition, outcome, and stop clauses.
 */
export function splitRuleClauses(maskedText, ruleId = null) {
  let body = maskedText.trim();
  let stopText = '';

  const stopMatch = STOP_CLAUSE_RE.exec(body);
  if (stopMatch) {
    stopText = stopMatch[1].trim();
    body = body.slice(0, stopMatch.index).trim().replace(/[.,;]+$/, '').trim();
  }

  // Case 1: Condition-first ("If <cond>, then <outcome>" or "When <cond>, <outcome>")
  const condFirstPrefix = /^(?:if|when)\s+/i.exec(body);
  if (condFirstPrefix) {
    const inner = body.slice(condFirstPrefix[0].length);
    const thenMatch = findLastOutsideParens(
      inner,
      /,\s*(?:then\s+)?(?=(?:approve|hold|decline)\b)/gi,
    );
    if (!thenMatch) {
      throw new RuleCompilationError('Could not locate outcome clause in condition-first rule', {
        ruleId,
        stage: 'tokenizer',
      });
    }

    const conditionText = inner.slice(0, thenMatch.index).trim();
    const outcomeText = inner.slice(thenMatch.index + thenMatch[0].length).trim();

    if (!stopText) {
      const inlineStop = INLINE_STOP_RE.exec(outcomeText);
      if (inlineStop) stopText = inlineStop[1].trim();
    }

    return { conditionText, outcomeText, stopText };
  }

  // Case 2: Outcome-first ("Decline it ... when <cond>" or "Hold it ... if <cond>")
  const outcomeFirstStart = /^(?:approve|hold|decline)\b/i.test(body);
  if (outcomeFirstStart) {
    const splitMatch = findOutsideParens(body, /\s+(?:when|if)\s+/i);
    if (!splitMatch) {
      throw new RuleCompilationError('Could not locate condition clause in outcome-first rule', {
        ruleId,
        stage: 'tokenizer',
      });
    }

    let outcomeText = body.slice(0, splitMatch.index).trim();
    const conditionText = body.slice(splitMatch.index + splitMatch[0].length).trim();

    if (!stopText) {
      const inlineStop = INLINE_STOP_RE.exec(outcomeText);
      if (inlineStop) {
        stopText = inlineStop[1].trim();
        outcomeText = outcomeText.replace(INLINE_STOP_RE, '').trim();
      }
    }

    return { conditionText, outcomeText, stopText };
  }

  throw new RuleCompilationError('Rule text must start with condition (If/When) or outcome', {
    ruleId,
    stage: 'tokenizer',
  });
}
