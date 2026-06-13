const crypto = require('crypto');
const IdempotencyKey = require('../models/IdempotencyKey');

module.exports = async (req, res, next) => {
  const key = req.headers['idempotency-key'];
  if (!key) return next();

  const bodyHash = crypto
    .createHash('sha256')
    .update(JSON.stringify(req.body))
    .digest('hex');

  const existing = await IdempotencyKey.findOne({ key, userId: req.user._id });

  if (existing) {
    if (existing.bodyHash !== bodyHash)
      return res.status(409).json({ error: 'Idempotency key reused with different body' });
    return res.status(existing.statusCode).json(existing.response);
  }

  // Intercept the response to save it
  const originalJson = res.json.bind(res);
  res.json = async (body) => {
    await IdempotencyKey.create({
      key,
      userId: req.user._id,
      bodyHash,
      response: body,
      statusCode: res.statusCode
    });
    return originalJson(body);
  };

  next();
};