const mongoose = require('mongoose');

const bookingSchema = new mongoose.Schema({
  user:      { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  room:      { type: mongoose.Schema.Types.ObjectId, ref: 'Room', required: true },
  date:      { type: String, required: true },    // "YYYY-MM-DD"
  startTime: { type: String, required: true },    // "HH:MM"
  endTime:   { type: String, required: true },
  attendees: { type: Number, required: true },
  purpose:   { type: String },
  status:    { type: String, enum: ['confirmed','cancelled','waitlisted'], default: 'confirmed' },
  seriesId:  { type: String, default: null },
  waitlistPosition: { type: Number, default: null }
}, { timestamps: true });

// Compound unique index — prevents duplicate confirmed bookings (race safety layer 1)
bookingSchema.index(
  { room: 1, date: 1, startTime: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: 'confirmed' } }
);

module.exports = mongoose.model('Booking', bookingSchema);