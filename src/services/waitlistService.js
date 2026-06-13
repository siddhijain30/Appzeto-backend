const Booking = require('../models/Booking');
const AuditLog = require('../models/AuditLog');
const creditService = require('./creditService');
const { toMinutes } = require('../utils/timeUtils');

async function addToWaitlist(userId, body, conflictingDates) {
  const { roomId, date, startTime, endTime, attendees, purpose } = body;

  // Find next queue position for this slot
  const lastInQueue = await Booking.findOne({
    room: roomId, date, startTime, endTime, status: 'waitlisted'
  }).sort({ waitlistPosition: -1 });

  const position = lastInQueue ? lastInQueue.waitlistPosition + 1 : 1;

  const entry = await Booking.create({
    user: userId, room: roomId, date, startTime, endTime,
    attendees, purpose, status: 'waitlisted', waitlistPosition: position
  });

  return { ...entry.toObject(), message: `Added to waitlist at position ${position}` };
}

async function promoteWaitlist(cancelledBooking) {
  const { room, date, startTime, endTime } = cancelledBooking;

  // Get all waitlisted entries for this slot, ordered by position
  const queue = await Booking.find({
    room, date, startTime, endTime, status: 'waitlisted'
  }).sort({ waitlistPosition: 1 });

  if (queue.length === 0) return;

  const skipped = [];

  for (const entry of queue) {
    // Check if the freed window fully fits this entry
    const entryStart = toMinutes(entry.startTime);
    const entryEnd   = toMinutes(entry.endTime);
    const freeStart  = toMinutes(startTime);
    const freeEnd    = toMinutes(endTime);

    if (entryStart >= freeStart && entryEnd <= freeEnd) {
      // Promote this entry
      entry.status = 'confirmed';
      entry.waitlistPosition = null;
      await entry.save();

      // Credit debit for the promoted booking
      const duration = entryEnd - entryStart;
      await creditService.debit(entry.user, entry._id, date, duration, 'Promoted from waitlist');

      // Renumber remaining queue
      const remaining = queue.filter(q => q._id.toString() !== entry._id.toString() && q.status === 'waitlisted');
      for (let i = 0; i < remaining.length; i++) {
        remaining[i].waitlistPosition = i + 1;
        await remaining[i].save();
      }

      // Audit log
      await AuditLog.create({
        event: 'waitlist_promotion',
        promoted: entry.user,
        skipped: skipped.map(s => s.user),
        triggeredBy: cancelledBooking._id,
        promotedBooking: entry._id
      });

      return;
    } else {
      skipped.push(entry);
    }
  }
}

module.exports = { addToWaitlist, promoteWaitlist };