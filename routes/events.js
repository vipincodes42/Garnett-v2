var express = require('express');
var router = express.Router();

var controller = require('../controllers/eventsController');
var { requireMember, requireEventManager, validateKeys } = require('../controllers/authHelpers');

/// EVENT ROUTES ///
// Every route needs a signed-in, non-pledge member
router.use(validateKeys);
router.use(requireMember);

// GET requests
router.get('/', controller.get_events);
router.get('/detail', controller.get_event);
router.get('/members', requireEventManager, controller.get_members);

// PUT requests
router.put('/', requireEventManager, controller.create_event);
router.put('/update', requireEventManager, controller.update_event);
router.put('/rsvp', controller.rsvp);
router.put('/checkin', controller.check_in);

// DELETE requests
router.delete('/', requireEventManager, controller.delete_event);

module.exports = router;
