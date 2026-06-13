const creditService = require('../services/creditService');

exports.myCredits = async (req, res, next) => {
  try {
    const { week } = req.query;
    const ledger = await creditService.getWeekLedger(req.user._id, week || new Date().toISOString());
    res.json(ledger);
  } catch (err) { next(err); }
};