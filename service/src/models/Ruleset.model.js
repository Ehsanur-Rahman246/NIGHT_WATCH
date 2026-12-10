const mongoose = require('mongoose');

const rulesetSchema = new mongoose.Schema(
  {
    session_id: { type: String, required: true, index: true },
    version: { type: String },
    raw: { type: mongoose.Schema.Types.Mixed },
    compiled: { type: mongoose.Schema.Types.Mixed },
    active: { type: Boolean, default: true },
    applied_at: { type: Date, default: Date.now },
  },
  { versionKey: false, strict: false, collection: 'rulesets' }
);

rulesetSchema.index({ session_id: 1, applied_at: -1 });

module.exports = mongoose.models.Ruleset || mongoose.model('Ruleset', rulesetSchema);
