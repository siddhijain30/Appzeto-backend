const Room = require('../models/Room');
const Booking = require('../models/Booking');
const { toMinutes } = require('../services/bookingService');

exports.availability = async (req, res, next) => {
  try {
    const { date } = req.query;
    if (!date) return res.status(400).json({ error: 'date is required' });

    const rooms = await Room.find();
    const result = [];

    for (const room of rooms) {
      const bookings = await Booking.find({
        room: room._id, date, status: 'confirmed'
      }).sort('startTime');

      // Compute free slots within 09:00–19:00
      const freeSlots = [];
      let cursor = toMinutes('09:00');
      const dayEnd = toMinutes('19:00');

      for (const b of bookings) {
        const bs = toMinutes(b.startTime);
        const be = toMinutes(b.endTime);
        if (cursor < bs) {
          freeSlots.push({ start: toHHMM(cursor), end: toHHMM(bs) });
        }
        cursor = Math.max(cursor, be);
      }
      if (cursor < dayEnd) freeSlots.push({ start: toHHMM(cursor), end: toHHMM(dayEnd) });

      result.push({ room: room.name, capacity: room.capacity, freeSlots });
    }

    res.json(result);
  } catch (err) { next(err); }
};

function toHHMM(minutes) {
  const h = String(Math.floor(minutes / 60)).padStart(2, '0');
  const m = String(minutes % 60).padStart(2, '0');
  return `${h}:${m}`;
}