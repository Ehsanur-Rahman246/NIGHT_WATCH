import { describe, expect, it } from "vitest";
import { evaluateOperator } from "../../src/engine/evaluator/operatorEvaluator.js";

describe("operatorEvaluator", () => {
  describe("missing values", () => {
    it("treats null and undefined as missing", () => {
      expect(evaluateOperator(null, "is_missing", null)).toBe(true);
      expect(evaluateOperator(undefined, "is_missing", null)).toBe(true);
    });

    it("does not treat an empty string as missing", () => {
      expect(evaluateOperator("", "is_missing", null)).toBe(false);
    });

    it("returns false for ordinary operators when the fact is missing", () => {
      expect(evaluateOperator(null, "eq", 1)).toBe(false);
      expect(evaluateOperator(undefined, "neq", 1)).toBe(false);
      expect(evaluateOperator(null, "not_in", [1, 2])).toBe(false);
    });
  });

  describe("strict equality and types", () => {
    it("uses strict equality for eq and neq", () => {
      expect(evaluateOperator(1, "eq", 1)).toBe(true);
      expect(evaluateOperator(1, "neq", 2)).toBe(true);
      expect(evaluateOperator("1", "eq", 1)).toBe(false);
      expect(evaluateOperator(true, "eq", 1)).toBe(false);
    });

    it("does not trim or case-fold strings", () => {
      expect(evaluateOperator("Dhaka", "eq", "Dhaka")).toBe(true);
      expect(evaluateOperator("Dhaka", "eq", "dhaka")).toBe(false);
      expect(evaluateOperator("Dhaka ", "eq", "Dhaka")).toBe(false);
    });
  });

  describe("numeric comparisons", () => {
    it.each([
      [5, "gt", 4, true],
      [5, "gte", 5, true],
      [5, "lt", 6, true],
      [5, "lte", 5, true],
      [5, "gt", 5, false],
      ["5", "gt", 4, false],
      [5.5, "gt", 4, false],
      [5, "gte", "5", false],
    ])("%s %s %s => %s", (fact, op, value, expected) => {
      expect(evaluateOperator(fact, op, value)).toBe(expected);
    });
  });

  describe("membership", () => {
    it("checks membership without coercing JSON types", () => {
      expect(evaluateOperator(2, "in", [1, 2, 3])).toBe(true);
      expect(evaluateOperator("2", "in", [1, 2, 3])).toBe(false);
      expect(evaluateOperator(2, "not_in", [1, 3])).toBe(true);
    });

    it("handles empty membership lists as specified", () => {
      expect(evaluateOperator(2, "in", [])).toBe(false);
      expect(evaluateOperator(2, "not_in", [])).toBe(true);
    });

    it("returns false for not_in when the fact is missing", () => {
      expect(evaluateOperator(null, "not_in", [])).toBe(false);
    });
  });

  describe("contains_any", () => {
    it("matches case-insensitive substrings", () => {
      expect(evaluateOperator("Payment from DHAKA", "contains_any", ["dhaka"])).toBe(true);
    });

    it("normalizes Unicode to NFC before matching", () => {
      const decomposed = "Cafe\u0301";
      const composed = "CAFÉ";
      expect(evaluateOperator(decomposed, "contains_any", [composed])).toBe(true);
    });

    it("returns false for an empty list or a non-string fact", () => {
      expect(evaluateOperator("Dhaka", "contains_any", [])).toBe(false);
      expect(evaluateOperator(123, "contains_any", ["12"])).toBe(false);
    });
  });
});
