import { isDatabaseReady } from '../config/database.js';
import Event from '../models/Event.model.js';

export async function saveEvent(sessionId, event, payloadHash, status, body) {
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
      { upsert: true },
    );
    return true;
  } catch {
    return false;
  }
}

export async function findEvent(sessionId, seq) {
  if (!isDatabaseReady()) return null;
  try {
    return await Event.findOne({ session_id: sessionId, seq }).lean();
  } catch {
    return null;
  }
}
