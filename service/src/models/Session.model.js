const mongoose = require('mongoose');

const sessionSchema = new mongoose.Schema(
  {
    session_id: { type: String, required: true, unique: true, index: true },
    config: { type: mongoose.Schema.Types.Mixed, default: {} },
    status: { type: String, default: 'ACTIVE' },
    nextExpectedSeq: { type: Number, default: 1 },
    skipToSeq: { type: Number, default: 0 },
    openedAt: { type: Date, default: Date.now },
    lastActivityAt: { type: Date, default: Date.now },
  },
  { versionKey: false, strict: false, collection: 'sessions' }
);

module.exports = mongoose.models.Session || mongoose.model('Session', sessionSchema);
