const mongoose = require('mongoose');

const idempotencySchema = new mongoose.Schema({
  key:        { type: String, required: true, unique: true },
  userId:     { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  bodyHash:   { type: String, required: true },
  response:   { type: mongoose.Schema.Types.Mixed },
  statusCode: { type: Number }
}, { timestamps: true });

// Auto-expire after 24 hours
idempotencySchema.index({ createdAt: 1 }, { expireAfterSeconds: 86400 });

module.exports = mongoose.model('IdempotencyKey', idempotencySchema);