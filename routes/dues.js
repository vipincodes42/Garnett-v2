var express = require('express');
var router = express.Router();

var controller = require('../controllers/duesController');
var { requireMember, requireTreasurer, validateKeys } = require('../controllers/authHelpers');

/// DUES ROUTES ///
// Every route needs a signed-in, non-pledge member
router.use(validateKeys);
router.use(requireMember);

// GET requests
router.get('/me', controller.get_my_dues);
router.get('/all', requireTreasurer, controller.get_all_dues);
router.get('/roster', requireTreasurer, controller.get_dues_roster);
router.get('/pending', requireTreasurer, controller.get_pending_payments);

// PUT requests
router.put('/', requireTreasurer, controller.create_dues);
router.put('/update', requireTreasurer, controller.update_dues);
router.put('/members', requireTreasurer, controller.set_dues_member);
router.put('/waive', requireTreasurer, controller.set_waiver);
router.put('/settings', requireTreasurer, controller.update_settings);
router.put('/payment', controller.create_payment);
router.put('/payment/review', requireTreasurer, controller.review_payment);

// DELETE requests
router.delete('/', requireTreasurer, controller.delete_dues);
router.delete('/payment', controller.delete_payment);

module.exports = router;
