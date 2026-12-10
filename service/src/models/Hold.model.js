const mongoose = require('mongoose');

const holdSchema = new mongoose.Schema(
  {
    session_id: { type: String, required: true, index: true },
    ref_seq: { type: Number, required: true },
    account_id: { type: String },
    amount: { type: Number },
    rail: { type: String },
    counterparty_account_id: { type: String },
    status: { type: String, default: 'OPEN' },
    created_ts: { type: String },
    resolved_ts: { type: String },
  },
  { versionKey: false, strict: false, collection: 'holds' }
);

holdSchema.index({ session_id: 1, ref_seq: 1 }, { unique: true });

module.exports = mongoose.models.Hold || mongoose.model('Hold', holdSchema);
