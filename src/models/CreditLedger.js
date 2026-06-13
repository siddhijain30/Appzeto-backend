const mongoose = require('mongoose');

const ledgerSchema = new mongoose.Schema({
  user:      { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  booking:   { type: mongoose.Schema.Types.ObjectId, ref: 'Booking' },
  weekStart: { type: String, required: true },   // Monday "YYYY-MM-DD"
  type:      { type: String, enum: ['debit','credit'], required: true },
  minutes:   { type: Number, required: true },
  reason:    { type: String }
}, { timestamps: true });

module.exports = mongoose.model('CreditLedger', ledgerSchema);