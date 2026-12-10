// service/src/engine/compiler/ruleCompiler.js
// Owner: Member 3 (rule language & compiler)
//
// Compiles a raw ruleset ({ version, default, rules }) from SESSION_START or RULES_UPDATE
// into executable AST rules. Supports COMPILER_MODE = deterministic | hybrid | gemini.

import { normalizeRuleText } from '../language/normalization.js';
import { validateCompiledRule } from '../language/grammar.js';
import { splitRuleClauses } from './phraseTokenizer.js';
import { parseOutcome } from './outcomeParser.js';
import { parseCondition } from './conditionParser.js';
import { RuleCompilationError } from './compilerErrors.js';

/** Compile one English rule deterministically. Throws RuleCompilationError on failure. */
export function compileSingleRuleDeterministic(rawRule) {
  if (!rawRule || typeof rawRule !== 'object') {
    throw new RuleCompilationError('Rule must be an object', { stage: 'input' });
  }

  const norm = normalizeRuleText(rawRule.text);
  if (norm.error) {
    throw new RuleCompilationError(norm.error, {
      ruleId: rawRule.id,
      stage: 'normalization',
    });
  }

  const { conditionText, outcomeText, stopText } = splitRuleClauses(norm.masked, rawRule.id);
  const { then, stop } = parseOutcome(outcomeText, stopText, rawRule.id);
  const when = parseCondition(conditionText, norm.literals, rawRule.id);

  const compiled = {
    id: rawRule.id,
    priority: rawRule.priority,
    enabled: rawRule.enabled,
    when,
    then,
    stop,
  };

  const grammarErr = validateCompiledRule(compiled);
  if (grammarErr) {
    throw new RuleCompilationError(grammarErr, {
      ruleId: rawRule.id,
      stage: 'grammar',
    });
  }

  return compiled;
}

/** Optional Gemini Flash fallback for COMPILER_MODE=hybrid|gemini. */
async function compileSingleRuleWithGemini(rawRule) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new RuleCompilationError('GEMINI_API_KEY is not configured', {
      ruleId: rawRule.id,
      stage: 'gemini',
    });
  }

  const prompt = [
    'Convert this Night Watch banking fraud rule into strict JSON:',
    '{"when": <condition>, "then": {"decision": "APPROVE|HOLD|DECLINE", "reason": "ACCOUNT_TAKEOVER|MULE_ACTIVITY|SOCIAL_ENGINEERING_SCAM|CARD_TESTING|DORMANT_REACTIVATION|NONE", "freeze": boolean}, "stop": boolean}',
    'Return ONLY JSON. Rule text:',
    rawRule.text,
  ].join('\n');

  const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0 },
    }),
  });

  if (!resp.ok) {
    throw new RuleCompilationError(`Gemini API HTTP ${resp.status}`, {
      ruleId: rawRule.id,
      stage: 'gemini',
    });
  }

  const data = await resp.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new RuleCompilationError('Empty Gemini response', {
      ruleId: rawRule.id,
      stage: 'gemini',
    });
  }

  const parsed = JSON.parse(rawText);
  const compiled = {
    id: rawRule.id,
    priority: rawRule.priority,
    enabled: rawRule.enabled,
    when: parsed.when,
    then: {
      decision: parsed.then?.decision,
      reason: parsed.then?.reason,
      freeze: Boolean(parsed.then?.freeze),
    },
    stop: Boolean(parsed.stop),
  };

  const grammarErr = validateCompiledRule(compiled);
  if (grammarErr) {
    throw new RuleCompilationError(grammarErr, {
      ruleId: rawRule.id,
      stage: 'grammar',
    });
  }

  return compiled;
}

/**
 * Compile a complete raw ruleset into { ok, ruleset, errors }.
 */
export async function compileRuleset(rawRuleset) {
  if (!rawRuleset || typeof rawRuleset !== 'object' || !Array.isArray(rawRuleset.rules)) {
    return {
      ok: false,
      ruleset: null,
      errors: ['Ruleset must be an object with a rules array'],
    };
  }

  const mode = (process.env.COMPILER_MODE || 'deterministic').toLowerCase();
  const compiledRules = [];
  const errors = [];

  for (const rawRule of rawRuleset.rules) {
    try {
      let compiled;
      if (mode === 'gemini') {
        compiled = await compileSingleRuleWithGemini(rawRule);
      } else {
        try {
          compiled = compileSingleRuleDeterministic(rawRule);
        } catch (detErr) {
          if (mode === 'hybrid') {
            compiled = await compileSingleRuleWithGemini(rawRule);
          } else {
            throw detErr;
          }
        }
      }
      compiledRules.push(compiled);
    } catch (err) {
      errors.push(`${rawRule?.id ?? 'unknown'}: ${err.message}`);
    }
  }

  if (errors.length > 0) {
    return { ok: false, ruleset: null, errors };
  }

  return {
    ok: true,
    ruleset: {
      version: rawRuleset.version,
      default: rawRuleset.default,
      rules: compiledRules,
    },
    errors: [],
  };
}
