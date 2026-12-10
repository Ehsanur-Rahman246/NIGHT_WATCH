const mongoose = require('mongoose');

const accountSchema = new mongoose.Schema(
  {
    session_id: { type: String, required: true, index: true },
    account_id: { type: String, required: true, index: true },
    customer_id: { type: String },
    opening_balance: { type: Number },
    ledger_balance: { type: Number },
    available_balance: { type: Number },
    reserved_amount: { type: Number, default: 0 },
    frozen: { type: Boolean, default: false },
  },
  { versionKey: false, strict: false, collection: 'accounts' }
);

accountSchema.index({ session_id: 1, account_id: 1 }, { unique: true });

module.exports = mongoose.models.Account || mongoose.model('Account', accountSchema);
