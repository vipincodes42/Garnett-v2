const admin = require('firebase-admin');

// Shared auth for the dues and events APIs.
//
// The older routes trust a displayName sent by the client. Dues move money, so
// these routes instead verify the Firebase ID token the client sends in the
// Authorization header ("Bearer <token>"). The token's `name` claim is the
// displayName set at signup (firstName + lastName, spaces removed), which is
// also the user's key under /users.
//
// Roles live in the database so officers can change hands without a deploy:
//   /roles/treasurer/<displayName>: true     -> can manage dues and payments
//   /roles/events/<displayName>: true        -> can manage events
// Users with status 'pipm' can always manage events.

function getUser(displayName) {
  if (!displayName) {
    return Promise.resolve(null);
  }
  return admin.database().ref(`/users/${displayName}`).once('value')
    .then((user) => user.val());
}

function hasRole(role, displayName) {
  return admin.database().ref(`/roles/${role}/${displayName}`).once('value')
    .then((snapshot) => snapshot.val() === true);
}

function isTreasurer(displayName) {
  return hasRole('treasurer', displayName);
}

function isEventManager(displayName, user) {
  if (user && user.status === 'pipm') {
    return Promise.resolve(true);
  }
  return Promise.all([hasRole('events', displayName), isTreasurer(displayName)])
    .then(([events, treasurer]) => events || treasurer);
}

// Express middleware. Verifies the token, loads the user, and rejects pledges
// (pledges only ever see the Pledge App). Sets req.viewer = { displayName, user }.
function requireMember(req, res, next) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer (.+)$/);

  if (!match) {
    return res.status(401).send('Please log in again.');
  }

  admin.auth().verifyIdToken(match[1])
    .then((decoded) => {
      const displayName = (decoded.name || '').replace(/\s/g, '');
      return getUser(displayName).then((user) => ({ displayName, user }));
    })
    .then(({ displayName, user }) => {
      if (!user || user.status === 'pledge') {
        return res.sendStatus(403);
      }
      req.viewer = { displayName, user };
      next();
    })
    .catch(() => res.status(401).send('Please log in again.'));
}

function requireTreasurer(req, res, next) {
  isTreasurer(req.viewer.displayName)
    .then((ok) => (ok ? next() : res.sendStatus(403)))
    .catch(() => res.sendStatus(500));
}

function requireEventManager(req, res, next) {
  const { displayName, user } = req.viewer;
  isEventManager(displayName, user)
    .then((ok) => (ok ? next() : res.sendStatus(403)))
    .catch(() => res.sendStatus(500));
}

function fullName(user) {
  return `${user.firstName} ${user.lastName}`;
}

// Ids and names are used inside database paths, so a value containing "/"
// could reach another node. Reject anything that isn't a plain key.
const KEY_FIELDS = ['duesId', 'paymentId', 'memberName', 'eventId'];
const VALID_KEY = /^[^.#$[\]/\s]{1,128}$/;

function validateKeys(req, res, next) {
  const sources = [req.query || {}, req.body || {}];
  for (const source of sources) {
    for (const field of KEY_FIELDS) {
      const value = source[field];
      if (value !== undefined && (typeof value !== 'string' || !VALID_KEY.test(value))) {
        return res.status(400).send(`Invalid ${field}.`);
      }
    }
  }
  next();
}

module.exports = {
  validateKeys,
  getUser,
  isTreasurer,
  isEventManager,
  requireMember,
  requireTreasurer,
  requireEventManager,
  fullName
};
