const router = require('express').Router();
const auth = require('../middleware/auth');
const { myCredits } = require('../controllers/userController');
router.get('/me/credits', auth, myCredits);
module.exports = router;