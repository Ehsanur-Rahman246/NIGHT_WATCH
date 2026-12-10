import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { compileRuleset } from "../../src/services/ruleset.service.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const fixturesDir = path.resolve(__dirname, "../fixtures/rulesets");

async function readJson(filename) {
  return JSON.parse(
    await readFile(path.join(fixturesDir, filename), "utf8")
  );
}

function makeRuleset(text, id = "TEST-RULE") {
  return {
    version: "TEST-1",
    default: { decision: "APPROVE", reason: "NONE" },
    rules: [
      {
        id,
        priority: 10,
        enabled: true,
        text
      }
    ]
  };
}

describe("rule compiler", () => {
  it("compiles the actual Night 0 R-1 ruleset", async () => {
    const rawRuleset = await readJson("night0.rules.json");
    const result = await compileRuleset(rawRuleset);

    expect(result).toHaveProperty("ok", true);
    expect(result.ruleset.version).toBe("R-1");
    expect(result.ruleset.default).toEqual({
      decision: "APPROVE",
      reason: "NONE"
    });
    expect(result.ruleset.rules).toHaveLength(1);
  });

  it("compiles the paraphrase regression cases", async () => {
    const fixture = await readJson("paraphrases.json");

    expect(fixture.cases.length).toBeGreaterThanOrEqual(10);

    for (const testCase of fixture.cases) {
      const result = await compileRuleset(
        makeRuleset(testCase.text, testCase.id)
      );

      expect(
        result.ok,
        `${testCase.id} (${testCase.category}) should compile: ${JSON.stringify(result.errors)}`
      ).toBe(true);

      expect(result.ruleset.rules).toHaveLength(1);
    }
  });

  it("rejects a rule with no required outcome/continuation instruction", async () => {
    const result = await compileRuleset(
      makeRuleset(
        "If the transfer amount is 50000 Taka or more, then decline it as an account takeover.",
        "MISSING-STOP"
      )
    );

    expect(result.ok).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("does not interpret outcome words inside a quoted memo as rule actions", async () => {
    const result = await compileRuleset(
      makeRuleset(
        'If the memo contains the string "freeze the account", then approve it as NONE and keep checking the rest.',
        "QUOTED-OUTCOME"
      )
    );

    expect(result.ok).toBe(true);
  });
});
