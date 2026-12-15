const admin = require('firebase-admin');
const { isEventManager, fullName } = require('./authHelpers');

// Data model
//   /events/<id>: {
//     title, description, location, category,
//     start, end (ms timestamps), capacity (0 = no limit),
//     checkInCode,                         // only shown to event managers
//     rsvps: { <displayName>: 'going' | 'maybe' | 'no' },
//     attendance: { <displayName>: { at, by } },
//     createdBy, createdAt
//   }
//
// Members RSVP and check themselves in with the code read out at the event.
// Managers create events and can check anyone in by hand.

const CATEGORIES = ['chapter', 'social', 'professional', 'service', 'brotherhood', 'other'];
const RSVP_OPTIONS = ['going', 'maybe', 'no'];
// Self check-in opens an hour before and closes two hours after the event
const CHECKIN_BEFORE = 60 * 60 * 1000;
const CHECKIN_AFTER = 2 * 60 * 60 * 1000;

const db = () => admin.database();

function cleanText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function makeCode() {
  // 6 characters, no lookalikes (0/O, 1/I/L)
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

function countRsvps(rsvps) {
  const counts = { going: 0, maybe: 0, no: 0 };
  Object.keys(rsvps || {}).forEach((name) => {
    if (counts[rsvps[name]] !== undefined) counts[rsvps[name]] += 1;
  });
  return counts;
}

function summarize(id, event, displayName, manager) {
  const summary = {
    id,
    title: event.title,
    description: event.description || '',
    location: event.location || '',
    category: event.category,
    start: event.start,
    end: event.end,
    capacity: event.capacity || 0,
    createdBy: event.createdBy,
    rsvpCounts: countRsvps(event.rsvps),
    attendanceCount: Object.keys(event.attendance || {}).length,
    myRsvp: (event.rsvps || {})[displayName] || null,
    checkedIn: Boolean((event.attendance || {})[displayName])
  };
  if (manager) {
    summary.checkInCode = event.checkInCode;
  }
  return summary;
}

function validateEvent(body) {
  const title = cleanText(body.title, 100);
  const start = Number(body.start);
  const end = Number(body.end);
  const capacity = body.capacity ? parseInt(body.capacity, 10) : 0;
  const category = CATEGORIES.includes(body.category) ? body.category : 'other';

  if (!title) return { error: 'Give the event a title.' };
  if (!Number.isFinite(start) || !Number.isFinite(end)) return { error: 'Pick a start and end time.' };
  if (end <= start) return { error: 'The event has to end after it starts.' };
  if (!Number.isInteger(capacity) || capacity < 0 || capacity > 10000) {
    return { error: 'Capacity must be a whole number (0 for no limit).' };
  }

  return {
    event: {
      title,
      description: cleanText(body.description, 1000),
      location: cleanText(body.location, 200),
      category,
      start,
      end,
      capacity
    }
  };
}

// GET /api/events?scope=upcoming|past
exports.get_events = function(req, res) {
  const { displayName, user } = req.viewer;
  const scope = req.query.scope === 'past' ? 'past' : 'upcoming';
  const now = Date.now();

  let query = db().ref('/events').orderByChild('end');
  query = scope === 'past' ? query.endAt(now).limitToLast(50) : query.startAt(now);

  Promise.all([query.once('value'), isEventManager(displayName, user)])
  .then(([events, manager]) => {
    const items = [];
    events.forEach((event) => {
      items.push(summarize(event.key, event.val(), displayName, manager));
    });
    items.sort((a, b) => (scope === 'past' ? b.start - a.start : a.start - b.start));
    res.json({ events: items, isManager: manager, categories: CATEGORIES });
  })
  .catch((error) => res.status(500).send(error.message));
};

// GET /api/events/detail?eventId=
exports.get_event = function(req, res) {
  const { displayName, user } = req.viewer;
  const { eventId } = req.query;

  Promise.all([
    db().ref(`/events/${eventId}`).once('value'),
    db().ref('/users').once('value'),
    isEventManager(displayName, user)
  ])
  .then(([eventSnap, usersSnap, manager]) => {
    if (!eventSnap.exists()) return res.sendStatus(404);
    const event = eventSnap.val();
    const users = usersSnap.val() || {};
    const person = (name) => ({
      displayName: name,
      name: users[name] ? fullName(users[name]) : name,
      photoURL: users[name] ? users[name].photoURL : ''
    });
    const byName = (a, b) => a.name.localeCompare(b.name);

    const rsvps = { going: [], maybe: [], no: [] };
    Object.keys(event.rsvps || {}).forEach((name) => {
      const answer = event.rsvps[name];
      if (rsvps[answer]) rsvps[answer].push(person(name));
    });
    Object.keys(rsvps).forEach((key) => rsvps[key].sort(byName));

    const attendance = Object.keys(event.attendance || {})
      .map((name) => Object.assign(person(name), event.attendance[name]))
      .sort(byName);

    res.json(Object.assign(summarize(eventSnap.key, event, displayName, manager), {
      rsvps,
      attendance,
      isManager: manager
    }));
  })
  .catch((error) => res.status(500).send(error.message));
};

// GET /api/events/members (manager): everyone who can be checked in
exports.get_members = function(req, res) {
  db().ref('/users').once('value')
  .then((users) => {
    const members = [];
    users.forEach((user) => {
      const u = user.val();
      if (u.status !== 'pledge') {
        members.push({ displayName: user.key, name: fullName(u), status: u.status });
      }
    });
    members.sort((a, b) => a.name.localeCompare(b.name));
    res.json(members);
  })
  .catch((error) => res.status(500).send(error.message));
};

// PUT /api/events (manager)
exports.create_event = function(req, res) {
  const { event, error } = validateEvent(req.body);
  if (error) return res.status(400).send(error);

  db().ref('/events').push(Object.assign(event, {
    checkInCode: makeCode(),
    createdBy: req.viewer.displayName,
    createdAt: Date.now()
  }))
  .then((ref) => res.json({ id: ref.key }))
  .catch((err) => res.status(500).send(err.message));
};

// PUT /api/events/update (manager)
exports.update_event = function(req, res) {
  const { eventId } = req.body;
  const { event, error } = validateEvent(req.body);
  if (error) return res.status(400).send(error);

  const ref = db().ref(`/events/${eventId}`);
  ref.once('value')
  .then((snap) => {
    if (!snap.exists()) return res.sendStatus(404);
    if (req.body.resetCode) event.checkInCode = makeCode();
    return ref.update(event).then(() => res.sendStatus(200));
  })
  .catch((err) => res.status(500).send(err.message));
};

// DELETE /api/events (manager)
exports.delete_event = function(req, res) {
  db().ref(`/events/${req.body.eventId}`).remove()
  .then(() => res.sendStatus(200))
  .catch((error) => res.status(500).send(error.message));
};

// PUT /api/events/rsvp. Uses a transaction so two people can't both take the
// last spot.
exports.rsvp = function(req, res) {
  const { displayName } = req.viewer;
  const { eventId, response } = req.body;

  if (!RSVP_OPTIONS.includes(response)) return res.sendStatus(400);

  let failure = null;
  db().ref(`/events/${eventId}`).transaction((event) => {
    if (event === null) {
      // Not loaded yet or missing; let Firebase retry with real data
      return event;
    }
    failure = null;
    if (event.end < Date.now()) {
      failure = [400, 'This event is over.'];
      return undefined;
    }
    const rsvps = event.rsvps || {};
    const goingCount = countRsvps(rsvps).going;
    const alreadyGoing = rsvps[displayName] === 'going';
    if (response === 'going' && !alreadyGoing && event.capacity && goingCount >= event.capacity) {
      failure = [400, 'This event is full.'];
      return undefined;
    }
    rsvps[displayName] = response;
    event.rsvps = rsvps;
    return event;
  })
  .then(({ committed, snapshot }) => {
    if (failure) return res.status(failure[0]).send(failure[1]);
    if (!committed || !snapshot.exists()) return res.sendStatus(404);
    res.sendStatus(200);
  })
  .catch((error) => res.status(500).send(error.message));
};

// PUT /api/events/checkin
//   Member: { eventId, code } checks themselves in during the check-in window
//   Manager: { eventId, memberName, present } checks someone in or out by hand
exports.check_in = function(req, res) {
  const { displayName, user } = req.viewer;
  const { eventId, code, memberName, present } = req.body;
  const ref = db().ref(`/events/${eventId}`);

  Promise.all([ref.once('value'), isEventManager(displayName, user)])
  .then(([eventSnap, manager]) => {
    if (!eventSnap.exists()) return res.sendStatus(404);
    const event = eventSnap.val();

    if (memberName && memberName !== displayName) {
      if (!manager) return res.sendStatus(403);
      return db().ref(`/users/${memberName}`).once('value').then((member) => {
        if (!member.exists()) return res.sendStatus(404);
        const value = present === false ? null : { at: Date.now(), by: displayName };
        return ref.child(`attendance/${memberName}`).set(value)
          .then(() => res.sendStatus(200));
      });
    }

    const now = Date.now();
    if (now < event.start - CHECKIN_BEFORE || now > event.end + CHECKIN_AFTER) {
      return res.status(400).send('Check-in isn\'t open for this event right now.');
    }
    if (!manager && String(code || '').trim().toUpperCase() !== event.checkInCode) {
      return res.status(400).send('That check-in code isn\'t right.');
    }
    return ref.child(`attendance/${displayName}`)
      .set({ at: now, by: displayName })
      .then(() => res.sendStatus(200));
  })
  .catch((error) => res.status(500).send(error.message));
};

exports.CATEGORIES = CATEGORIES;
