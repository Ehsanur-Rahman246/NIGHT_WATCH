const { isDatabaseReady } = require('../config/database');
const Session = require('../models/Session.model');

async function saveSession(session) {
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
      { upsert: true }
    );
    return true;
  } catch (error) {
    return false;
  }
}

async function findSession(sessionId) {
  if (!isDatabaseReady()) return null;
  try {
    return await Session.findOne({ session_id: sessionId }).lean();
  } catch (error) {
    return null;
  }
}

module.exports = {
  saveSession,
  findSession,
};
