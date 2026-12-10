
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { compileRuleset } from "../src/services/ruleset.service.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const fixturePath = path.resolve(
  __dirname,
  "../tests/fixtures/rulesets/night0.rules.json"
);

async function main() {
  console.log("\nNight Watch — Rule Compiler Check\n");

  try {
    const rawRuleset = JSON.parse(
      await readFile(fixturePath, "utf8")
    );

    console.log("Loaded fixture: night0.rules.json");

    const result = await compileRuleset(rawRuleset);

    if (!result?.ok) {
      console.error("\nCompilation failed.");

      for (const error of result?.errors ?? []) {
        console.error(
          typeof error === "string"
            ? `- ${error}`
            : `- ${JSON.stringify(error)}`
        );
      }

      process.exitCode = 1;
      return;
    }

    const rules = result.ruleset?.rules ?? [];

    console.log("Compilation successful.");
    console.log(`Rules compiled: ${rules.length}`);
    console.log(
      `Ruleset version: ${result.ruleset?.version ?? "Unknown"}`
    );
    console.log("\nAll compiler checks passed.\n");
  } catch (error) {
    console.error("\nCompiler check could not complete.");
    console.error(error.message);

    process.exitCode = 1;
  }
}

main();
