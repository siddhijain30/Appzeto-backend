const router = require('express').Router();
const auth = require('../middleware/auth');
const { availability } = require('../controllers/roomController');
router.get('/availability', auth, availability);
module.exports = router;