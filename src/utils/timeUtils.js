/**
 * Convert an "HH:MM" string to total minutes since midnight.
 * @param {string} hhmm - e.g. "09:30"
 * @returns {number}
 */
function toMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

module.exports = { toMinutes };
