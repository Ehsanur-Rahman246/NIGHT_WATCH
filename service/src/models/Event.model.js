const mongoose = require('mongoose');

const eventSchema = new mongoose.Schema(
  {
    session_id: { type: String, required: true, index: true },
    seq: { type: Number, required: true },
    type: { type: String, required: true, index: true },
    ts: { type: String },
    payload: { type: mongoose.Schema.Types.Mixed },
    payload_hash: { type: String },
    status: { type: Number },
    response: { type: mongoose.Schema.Types.Mixed },
  },
  { versionKey: false, strict: false, collection: 'events' }
);

eventSchema.index({ session_id: 1, seq: 1 }, { unique: true });

module.exports = mongoose.models.Event || mongoose.model('Event', eventSchema);
