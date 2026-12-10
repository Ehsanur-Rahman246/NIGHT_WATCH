
const VALID_DECISIONS = new Set(["APPROVE", "HOLD", "DECLINE"]);

function isPlainObject(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

export function validateRulesetShape(ruleset) {
  const errors = [];

  if (!isPlainObject(ruleset)) {
    return {
      error: {
        code: "INVALID_RULESET",
        message: "Ruleset must be a JSON object.",
        details: [
          {
            path: "$",
            message: "Expected a plain object.",
          },
        ],
      },
    };
  }

  if (
    typeof ruleset.version !== "string" ||
    ruleset.version.trim() === ""
  ) {
    errors.push({
      path: "version",
      message: "version must be a non-empty string.",
    });
  }

  if (!isPlainObject(ruleset.default)) {
    errors.push({
      path: "default",
      message: "default must be an object.",
    });
  } else {
    if (!VALID_DECISIONS.has(ruleset.default.decision)) {
      errors.push({
        path: "default.decision",
        message: "decision must be APPROVE, HOLD, or DECLINE.",
      });
    }

    if (
      typeof ruleset.default.reason !== "string" ||
      ruleset.default.reason.trim() === ""
    ) {
      errors.push({
        path: "default.reason",
        message: "reason must be a non-empty string.",
      });
    }

    if (
      ruleset.default.freeze !== undefined &&
      typeof ruleset.default.freeze !== "boolean"
    ) {
      errors.push({
        path: "default.freeze",
        message: "freeze must be a boolean.",
      });
    }

    if (
      ruleset.default.freeze === true &&
      ruleset.default.decision !== "DECLINE"
    ) {
      errors.push({
        path: "default.freeze",
        message: "Only a DECLINE default may freeze an account.",
      });
    }
  }

  if (!Array.isArray(ruleset.rules)) {
    errors.push({
      path: "rules",
      message: "rules must be an array.",
    });
  } else {
    const seenIds = new Set();

    ruleset.rules.forEach((rule, index) => {
      const path = `rules[${index}]`;

      if (!isPlainObject(rule)) {
        errors.push({
          path,
          message: "Each rule must be an object.",
        });
        return;
      }

      if (
        typeof rule.id !== "string" ||
        rule.id.trim() === ""
      ) {
        errors.push({
          path: `${path}.id`,
          message: "Rule id must be a non-empty string.",
        });
      } else if (seenIds.has(rule.id)) {
        errors.push({
          path: `${path}.id`,
          message: `Duplicate rule id: ${rule.id}.`,
        });
      } else {
        seenIds.add(rule.id);
      }

      if (
        !Number.isInteger(rule.priority) ||
        rule.priority < 0
      ) {
        errors.push({
          path: `${path}.priority`,
          message: "priority must be a non-negative integer.",
        });
      }

      if (typeof rule.enabled !== "boolean") {
        errors.push({
          path: `${path}.enabled`,
          message: "enabled must be a boolean.",
        });
      }

      if (
        typeof rule.text !== "string" ||
        rule.text.trim() === ""
      ) {
        errors.push({
          path: `${path}.text`,
          message: "text must be a non-empty string.",
        });
      }
    });
  }

  if (errors.length > 0) {
    return {
      error: {
        code: "INVALID_RULESET",
        message: "Ruleset validation failed.",
        details: errors,
      },
    };
  }

  return {
    ruleset,
  };
}
