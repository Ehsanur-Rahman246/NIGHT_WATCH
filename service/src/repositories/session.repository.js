import { isDatabaseReady } from '../config/database.js';
import Session from '../models/Session.model.js';

export async function saveSession(session) {
  if (!isDatabaseReady()) return false;
  try {
    await Session.updateOne(
      { session_id: session.session_id },
      {
        $set: {
          session_id: session.session_id,
          config: session.config,
          status: session.status || 'ACTIVE',
          nextExpectedSeq: session.nextExpectedSeq,
          skipToSeq: session.skipToSeq || 0,
          lastActivityAt: new Date(),
        },
        $setOnInsert: { openedAt: session.createdAt || new Date() },
      },
      { upsert: true },
    );
    return true;
  } catch {
    return false;
  }
}

export async function findSession(sessionId) {
  if (!isDatabaseReady()) return null;
  try {
    return await Session.findOne({ session_id: sessionId }).lean();
  } catch {
    return null;
  }
}
