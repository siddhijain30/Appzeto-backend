const dayjs = require('dayjs');
const weekOfYear = require('dayjs/plugin/weekOfYear');
const isoWeek = require('dayjs/plugin/isoWeek');
dayjs.extend(weekOfYear);
dayjs.extend(isoWeek);

const CreditLedger = require('../models/CreditLedger');

const WEEKLY_BUDGET = 600; // minutes

function getWeekStart(date) {
  // ISO week: Monday is day 1 — reliable for all days including Sunday
  return dayjs(date).startOf('isoWeek').format('YYYY-MM-DD');
}

async function debit(userId, bookingId, date, minutes, reason) {
  const weekStart = getWeekStart(date);
  await CreditLedger.create({ user: userId, booking: bookingId, weekStart, type: 'debit', minutes, reason });
}

async function credit(userId, bookingId, date, minutes, reason) {
  const weekStart = getWeekStart(date);
  await CreditLedger.create({ user: userId, booking: bookingId, weekStart, type: 'credit', minutes, reason });
}

async function getWeekLedger(userId, week) {
  // week = any date in that week
  const weekStart = getWeekStart(week);
  const entries = await CreditLedger.find({ user: userId, weekStart }).sort('createdAt');

  let balance = WEEKLY_BUDGET;
  const ledger = [];

  for (const e of entries) {
    if (e.type === 'debit') balance -= e.minutes;
    else balance += e.minutes;
    ledger.push({ type: e.type, minutes: e.minutes, reason: e.reason, balanceAfter: balance });
  }

  return { weekStart, startingBalance: WEEKLY_BUDGET, entries: ledger, remainingBalance: balance };
}

function roundDownTo15(minutes) {
  return Math.floor(minutes / 15) * 15;
}

async function processCancel(userId, booking) {
  const { _id, date, startTime, endTime } = booking;
  const duration = (toMinutes(endTime) - toMinutes(startTime));
  const startDt = dayjs(`${date} ${startTime}`);
  const hoursUntil = startDt.diff(dayjs(), 'hour', true);

  let refund;
  if (hoursUntil >= 2) {
    refund = duration; // 100%
  } else {
    refund = roundDownTo15(duration * 0.5); // 50%, rounded down to 15
  }

  await credit(userId, _id, date, refund, `Cancellation refund (${hoursUntil >= 2 ? '100%' : '50%'})`);
  return refund;
}

function toMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

module.exports = { debit, credit, getWeekLedger, processCancel };