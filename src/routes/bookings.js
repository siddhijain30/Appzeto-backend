const router = require('express').Router();
const auth = require('../middleware/auth');
const idempotency = require('../middleware/idempotency');
const c = require('../controllers/bookingController');

router.post('/', auth, idempotency, c.create);
router.get('/', auth, c.list);
router.patch('/:id/cancel', auth, c.cancel);
router.patch('/series/:seriesId/cancel', auth, c.cancelSeries);

// Block DELETE everywhere
router.use((req, res, next) => {
  if (req.method === 'DELETE') return res.status(405).json({ error: 'DELETE is not allowed' });
  next();
});

module.exports = router;