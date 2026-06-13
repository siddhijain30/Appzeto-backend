const mongoose = require('mongoose');

const auditSchema = new mongoose.Schema({
  event:       { type: String },           // e.g. "waitlist_promotion"
  promoted:    { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  skipped:     [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  triggeredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking' }, // cancelled booking
  promotedBooking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking' }
}, { timestamps: true });

module.exports = mongoose.model('AuditLog', auditSchema);