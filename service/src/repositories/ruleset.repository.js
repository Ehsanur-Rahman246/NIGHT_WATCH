import { isDatabaseReady } from '../config/database.js';
import Ruleset from '../models/Ruleset.model.js';

export async function saveRuleset(sessionId, rawRuleset, compiledResult, active = true) {
  if (!isDatabaseReady()) return false;
  try {
    await Ruleset.create({
      session_id: sessionId,
      version: rawRuleset && rawRuleset.version,
      raw: rawRuleset,
      compiled: compiledResult && compiledResult.ruleset ? compiledResult.ruleset : null,
      active,
      applied_at: new Date(),
    });
    return true;
  } catch {
    return false;
  }
}
