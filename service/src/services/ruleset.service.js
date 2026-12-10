
import { validateRulesetShape } from "../validators/ruleset.validator.js";
import { compileRule } from "../engine/compiler/ruleCompiler.js";
import { evaluateRules as runRuleEvaluation } from "../engine/evaluator/ruleEvaluator.js";
import { resolveFact as runFactResolution } from "../engine/evaluator/factResolver.js";

function getDefault(ruleset) {
  if (
    ruleset?.default &&
    typeof ruleset.default === "object"
  ) {
    return ruleset.default;
  }

  return {
    decision: "APPROVE",
    reason: "NONE",
  };
}

function createError(code, message, details = []) {
  return {
    code,
    message,
    details,
  };
}

/**
 * Compile every rule in a ruleset.
 *
 * Returns:
 * {
 *   ok,
 *   ruleset: { version, default, rules },
 *   errors
 * }
 */
export async function compileRuleset(rawRuleset) {
  const validation = validateRulesetShape(rawRuleset);

  if (validation.error) {
    return {
      ok: false,
      ruleset: {
        version: rawRuleset?.version ?? null,
        default: getDefault(rawRuleset),
        rules: [],
      },
      errors: [validation.error],
    };
  }

  const source = validation.ruleset;
  const compiledRules = [];
  const errors = [];

  for (const rule of source.rules) {
    try {
      const result = await compileRule(rule);

      if (!result || result.ok !== true) {
        const ruleErrors = Array.isArray(result?.errors)
          ? result.errors
          : [];

        if (ruleErrors.length > 0) {
          errors.push(
            ...ruleErrors.map((error) => ({
              ...error,
              ruleId: rule.id,
            }))
          );
        } else {
          errors.push(
            createError(
              "RULE_COMPILATION_FAILED",
              `Failed to compile rule ${rule.id}.`,
              [{ ruleId: rule.id }]
            )
          );
        }

        continue;
      }

      const compiledRule =
        result.compiledRule ??
        result.rule ??
        result.ast;

      if (!compiledRule || typeof compiledRule !== "object") {
        errors.push(
          createError(
            "INVALID_COMPILER_RESULT",
            `Compiler returned an invalid result for rule ${rule.id}.`,
            [{ ruleId: rule.id }]
          )
        );

        continue;
      }

      compiledRules.push(compiledRule);
    } catch (error) {
      errors.push(
        createError(
          "RULE_COMPILATION_ERROR",
          error.message || `Unexpected error compiling ${rule.id}.`,
          [{ ruleId: rule.id }]
        )
      );
    }
  }

  const ok = errors.length === 0;

  return {
    ok,
    ruleset: {
      version: source.version,
      default: source.default,
      rules: ok ? compiledRules : [],
    },
    errors,
  };
}

/**
 * Compile and prepare a raw ruleset.
 */
export async function compileAndPrepareRuleset(rawRuleset) {
  return compileRuleset(rawRuleset);
}

/**
 * Apply a compilation result to a session.
 *
 * Failed SESSION_START:
 * Keep the session with its default and an empty rules array.
 *
 * Failed RULES_UPDATE:
 * Keep the previously active ruleset unchanged.
 */
export function applyCompiledRuleset(
  session,
  event,
  compiledResult
) {
  if (
    !session ||
    typeof session !== "object" ||
    !event ||
    typeof event !== "object"
  ) {
    return false;
  }

  const eventType = event.type;

  if (eventType === "SESSION_START") {
    const originalRuleset = event.config?.rules;

    if (compiledResult?.ok === true && compiledResult.ruleset) {
      session.ruleset = compiledResult.ruleset;
    } else {
      session.ruleset = {
        version:
          compiledResult?.ruleset?.version ??
          originalRuleset?.version ??
          null,
        default: getDefault(
          compiledResult?.ruleset ?? originalRuleset
        ),
        rules: [],
      };
    }

    return true;
  }

  if (eventType === "RULES_UPDATE") {
    if (
      compiledResult?.ok !== true ||
      !compiledResult.ruleset
    ) {
      return false;
    }

    session.ruleset = compiledResult.ruleset;
    return true;
  }

  return false;
}

/**
 * Evaluate an event against a compiled ruleset.
 */
export function evaluateRules(event, ruleset, state) {
  return runRuleEvaluation(event, ruleset, state);
}

/**
 * Resolve a fact keyword.
 *
 * Returns:
 * - A resolved value
 * - null for a valid but missing fact
 * - undefined for an unknown keyword
 */
export function resolveFact(keyword, event, state) {
  return runFactResolution(keyword, event, state);
}
