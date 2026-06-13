const Booking = require('../models/Booking');
const { createBookings } = require('../services/bookingService');
const { promoteWaitlist } = require('../services/waitlistService');
const creditService = require('../services/creditService');
const dayjs = require('dayjs');

exports.create = async (req, res, next) => {
  try {
    const result = await createBookings(req.user._id, req.body);
    res.status(201).json(result);
  } catch (err) { next(err); }
};

exports.list = async (req, res, next) => {
  try {
    const { date, roomId, page = 1, limit = 10 } = req.query;
    const filter = {};

    if (req.user.role !== 'admin') filter.user = req.user._id;
    if (date)   filter.date = date;
    if (roomId) filter.room = roomId;

    const skip = (Number(page) - 1) * Number(limit);
    const [bookings, totalCount] = await Promise.all([
      Booking.find(filter).skip(skip).limit(Number(limit)).populate('room user'),
      Booking.countDocuments(filter)
    ]);

    res.json({
      bookings,
      totalCount,
      totalPages: Math.ceil(totalCount / limit),
      page: Number(page)
    });
  } catch (err) { next(err); }
};

exports.cancel = async (req, res, next) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ error: 'Booking not found' });

    // Auth check
    if (req.user.role !== 'admin' && booking.user.toString() !== req.user._id.toString())
      return res.status(403).json({ error: 'Forbidden' });

    if (booking.status === 'cancelled')
      return res.status(400).json({ error: 'Booking already cancelled' });

    // Cannot cancel after start time
    const startDt = dayjs(`${booking.date} ${booking.startTime}`);
    if (dayjs().isAfter(startDt))
      return res.status(400).json({ error: 'Cannot cancel a booking that has already started' });

    booking.status = 'cancelled';
    await booking.save();

    // Refund credits
    await creditService.processCancel(booking.user, booking);

    // Promote waitlist
    await promoteWaitlist(booking);

    res.json({ message: 'Booking cancelled', booking });
  } catch (err) { next(err); }
};

exports.cancelSeries = async (req, res, next) => {
  try {
    const { seriesId } = req.params;
    const { from } = req.query;
    if (!from) return res.status(400).json({ error: 'from date is required' });

    const toCancel = await Booking.find({
      seriesId,
      date: { $gte: from },
      status: 'confirmed'
    });

    for (const b of toCancel) {
      const startDt = dayjs(`${b.date} ${b.startTime}`);
      if (dayjs().isAfter(startDt)) continue; // skip past ones
      b.status = 'cancelled';
      await b.save();
      await creditService.processCancel(b.user, b);
      await promoteWaitlist(b);
    }

    res.json({ message: `Cancelled ${toCancel.length} occurrence(s) from ${from}` });
  } catch (err) { next(err); }
};