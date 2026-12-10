// service/src/engine/compiler/compilerErrors.js
// Owner: Member 3 (rule language & compiler)

/** Error raised when a natural-English rule cannot be compiled deterministically. */
export class RuleCompilationError extends Error {
  constructor(message, { ruleId = null, stage = 'compiler' } = {}) {
    super(message);
    this.name = 'RuleCompilationError';
    this.ruleId = ruleId;
    this.stage = stage;
  }
}
