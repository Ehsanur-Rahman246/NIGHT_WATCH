const { isDatabaseReady } = require('../config/database');
const Event = require('../models/Event.model');

async function saveEvent(sessionId, event, payloadHash, status, body) {
  if (!isDatabaseReady()) return false;
  try {
    await Event.updateOne(
      { session_id: sessionId, seq: event.seq },
      {
        $set: {
          type: event.type,
          ts: event.ts,
          payload: event,
          payload_hash: payloadHash,
          status,
          response: body,
        },
      },
      { upsert: true }
    );
    return true;
  } catch (error) {
    return false;
  }
}

async function findEvent(sessionId, seq) {
  if (!isDatabaseReady()) return null;
  try {
    return await Event.findOne({ session_id: sessionId, seq }).lean();
  } catch (error) {
    return null;
  }
}

module.exports = {
  saveEvent,
  findEvent,
};
