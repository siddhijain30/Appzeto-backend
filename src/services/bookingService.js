const dayjs = require('dayjs');

const Booking = require('../models/Booking');
const Room = require('../models/Room');
const { v4: uuidv4 } = require('uuid');
const creditService = require('./creditService');
const waitlistService = require('./waitlistService');
const { toMinutes } = require('../utils/timeUtils');

const WORKING_START = '09:00';
const WORKING_END   = '19:00';
const MIN_DURATION  = 30;
const MAX_DURATION  = 180;
const MAX_ADVANCE_DAYS = 30;
const MAX_BOOKINGS_PER_DAY = 2;

function validateTimes(date, startTime, endTime) {
  const now = dayjs();
  const bookingDate = dayjs(date);

  if (bookingDate.isBefore(now.startOf('day')))
    throw { status: 400, message: 'Cannot book a past date' };

  if (bookingDate.diff(now.startOf('day'), 'day') > MAX_ADVANCE_DAYS)
    throw { status: 400, message: `Cannot book more than ${MAX_ADVANCE_DAYS} days in advance` };

  const start = toMinutes(startTime);
  const end   = toMinutes(endTime);
  const wsMin = toMinutes(WORKING_START);
  const weMin = toMinutes(WORKING_END);

  if (start < wsMin || end > weMin)
    throw { status: 400, message: `Bookings must be within working hours ${WORKING_START}–${WORKING_END}` };

  const duration = end - start;
  if (duration < MIN_DURATION)
    throw { status: 400, message: `Minimum booking duration is ${MIN_DURATION} minutes` };
  if (duration > MAX_DURATION)
    throw { status: 400, message: `Maximum booking duration is ${MAX_DURATION / 60} hours` };
}

async function checkOverlap(roomId, date, startTime, endTime, excludeId = null) {
  const start = toMinutes(startTime);
  const end   = toMinutes(endTime);

  const existing = await Booking.find({
    room: roomId,
    date,
    status: 'confirmed',
    ...(excludeId && { _id: { $ne: excludeId } })
  });

  return existing.filter(b => {
    const bs = toMinutes(b.startTime);
    const be = toMinutes(b.endTime);
    // Touching boundaries are OK; overlaps are not
    return start < be && end > bs;
  });
}

async function createBookings(userId, body) {
  const { roomId, date, startTime, endTime, attendees, purpose, recurrence, joinWaitlist } = body;

  const room = await Room.findById(roomId);
  if (!room) throw { status: 404, message: 'Room not found' };
  if (attendees > room.capacity)
    throw { status: 400, message: `Attendees (${attendees}) exceed room capacity (${room.capacity})` };

  // Build list of dates (expand recurrence)
  let dates = [date];
  if (recurrence) {
    if (recurrence.type !== 'weekly')
      throw { status: 400, message: 'Only weekly recurrence is supported' };
    if (recurrence.count > 8)
      throw { status: 400, message: 'Maximum recurrence count is 8' };
    for (let i = 1; i < recurrence.count; i++) {
      dates.push(dayjs(date).add(i, 'week').format('YYYY-MM-DD'));
    }
  }

  // Validate each occurrence
  for (const d of dates) {
    validateTimes(d, startTime, endTime);
  }

  // Check daily booking limit (non-waitlist only)
  if (!joinWaitlist) {
    for (const d of dates) {
      const dayCount = await Booking.countDocuments({
        user: userId, date: d, status: 'confirmed'
      });
      if (dayCount >= MAX_BOOKINGS_PER_DAY)
        throw { status: 400, message: `Maximum ${MAX_BOOKINGS_PER_DAY} active bookings per user per day (${d})` };
    }

    // Check weekly credit limit
    const duration = toMinutes(endTime) - toMinutes(startTime);
    for (const d of dates) {
      const ledger = await creditService.getWeekLedger(userId, d);
      if (ledger.remainingBalance < duration) {
        throw { status: 400, message: `Insufficient credits for week starting ${ledger.weekStart}. Required: ${duration}, Available: ${ledger.remainingBalance}` };
      }
    }
  }

  // Check overlaps for all occurrences BEFORE saving any
  const conflictingDates = [];
  for (const d of dates) {
    const overlaps = await checkOverlap(roomId, d, startTime, endTime);
    if (overlaps.length > 0) conflictingDates.push(d);
  }

  if (conflictingDates.length > 0) {
    if (joinWaitlist) {
      // Add to waitlist instead
      return waitlistService.addToWaitlist(userId, body, conflictingDates);
    }
    throw { status: 409, message: `Slot conflicts on dates: ${conflictingDates.join(', ')}` };
  }

  // All clear — save all occurrences atomically
  const seriesId = dates.length > 1 ? uuidv4() : null;
  const bookings = [];

  for (const d of dates) {
    const booking = await Booking.create({
      user: userId,
      room: roomId,
      date: d,
      startTime,
      endTime,
      attendees,
      purpose,
      status: 'confirmed',
      seriesId
    });
    // Debit credits
    const duration = toMinutes(endTime) - toMinutes(startTime);
    await creditService.debit(userId, booking._id, d, duration, `Booking ${booking._id}`);
    bookings.push(booking);
  }

  return dates.length === 1 ? bookings[0] : bookings;
}

module.exports = { createBookings, checkOverlap, toMinutes };