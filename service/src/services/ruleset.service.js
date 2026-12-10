// service/src/services/ruleset.service.js
// Owner: Member 3 (rule language & compiler)

import { compileRuleset as compileEngineRuleset } from '../engine/compiler/ruleCompiler.js';
import { validateRulesetShape } from '../validators/ruleset.validator.js';

export async function compileRuleset(rawRuleset) {
  return compileEngineRuleset(rawRuleset);
}

export async function compileAndPrepareRuleset(rawRuleset) {
  const shape = validateRulesetShape(rawRuleset);
  if (shape.error) {
    return { ok: false, ruleset: null, errors: [shape.error] };
  }
  return compileEngineRuleset(shape.ruleset);
}

export function applyCompiledRuleset(session, event, compiledResult) {
  if (!compiledResult || !compiledResult.ok || !compiledResult.ruleset) {
    if (event?.type === 'SESSION_START') {
      const rawRules = event.config?.rules;
      session.ruleset = {
        version: rawRules?.version ?? 'FAILED',
        default: rawRules?.default ?? { decision: 'APPROVE', reason: 'NONE' },
        rules: [],
      };
      session.compiledResult = compiledResult ?? { ok: false, ruleset: session.ruleset, errors: ['COMPILATION_FAILED'] };
    }
    return false;
  }

  session.ruleset = compiledResult.ruleset;
  session.compiledResult = compiledResult;
  return true;
}
