const admin = require('firebase-admin');
const { isTreasurer, fullName } = require('./authHelpers');

// Data model
//   /dues/<id>: {
//     title, description, amount (cents), dueDate (YYYY-MM-DD),
//     members: { <displayName>: true },   // who owes it, fixed at creation
//     waived: { <displayName>: true },
//     createdBy, createdAt
//   }
//   /payments/<id>: {
//     duesId, displayName, amount (cents), method, note,
//     status: 'pending' | 'confirmed' | 'rejected',
//     reportedBy, createdAt, reviewedBy?, reviewedAt?
//   }
//   /settings/dues: { venmoHandle, zelleContact }
//
// Members report payments (pending). Only treasurers confirm them, and only
// confirmed payments count toward a balance.

const METHODS = ['venmo', 'zelle', 'cash', 'check', 'other'];
const DUES_STATUSES = ['active', 'pipm', 'alumni'];

const db = () => admin.database();

function toCents(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0 || number > 100000) {
    return null;
  }
  return Math.round(number * 100);
}

function isDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value));
}

function cleanText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function snapshotToArray(snapshot) {
  const items = [];
  snapshot.forEach((child) => {
    items.push(Object.assign({ id: child.key }, child.val()));
  });
  return items;
}

function loadDuesAndPayments() {
  return Promise.all([
    db().ref('/dues').once('value'),
    db().ref('/payments').once('value')
  ]).then(([dues, payments]) => ({
    dues: snapshotToArray(dues),
    payments: snapshotToArray(payments)
  }));
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

// Works out what one member owes on one dues item
function memberLine(dues, displayName, payments) {
  const mine = payments.filter((p) =>
    p.duesId === dues.id && p.displayName === displayName);
  const paid = mine
    .filter((p) => p.status === 'confirmed')
    .reduce((sum, p) => sum + p.amount, 0);
  const pending = mine
    .filter((p) => p.status === 'pending')
    .reduce((sum, p) => sum + p.amount, 0);
  const waived = Boolean(dues.waived && dues.waived[displayName]);
  const balance = waived ? 0 : Math.max(dues.amount - paid, 0);

  let status = 'unpaid';
  if (waived) status = 'waived';
  else if (balance === 0) status = 'paid';
  else if (paid > 0) status = 'partial';
  if (status !== 'paid' && status !== 'waived' && dues.dueDate < today()) {
    status = 'overdue';
  }

  return { paid, pending, balance, waived, status, payments: mine };
}

function publicDues(dues) {
  return {
    id: dues.id,
    title: dues.title,
    description: dues.description || '',
    amount: dues.amount,
    dueDate: dues.dueDate,
    createdAt: dues.createdAt
  };
}

// GET /api/dues/me
exports.get_my_dues = function(req, res) {
  const { displayName } = req.viewer;

  Promise.all([
    loadDuesAndPayments(),
    db().ref('/settings/dues').once('value'),
    isTreasurer(displayName)
  ])
  .then(([{ dues, payments }, settings, treasurer]) => {
    const items = dues
      .filter((d) => d.members && d.members[displayName])
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .map((d) => Object.assign(publicDues(d), memberLine(d, displayName, payments)));

    const totalOwed = items.reduce((sum, d) => sum + d.balance, 0);

    res.json({
      dues: items,
      totalOwed,
      isTreasurer: treasurer,
      settings: settings.val() || {}
    });
  })
  .catch((error) => res.status(500).send(error.message));
};

// GET /api/dues/all (treasurer): every dues item with collection totals
exports.get_all_dues = function(req, res) {
  loadDuesAndPayments()
  .then(({ dues, payments }) => {
    const items = dues
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate))
      .map((d) => {
        const members = Object.keys(d.members || {});
        const lines = members.map((name) => memberLine(d, name, payments));
        const counts = { paid: 0, partial: 0, unpaid: 0, overdue: 0, waived: 0 };
        lines.forEach((line) => { counts[line.status] += 1; });

        return Object.assign(publicDues(d), {
          memberCount: members.length,
          collected: lines.reduce((sum, l) => sum + l.paid, 0),
          outstanding: lines.reduce((sum, l) => sum + l.balance, 0),
          counts
        });
      });

    const pendingPayments = payments.filter((p) => p.status === 'pending');

    res.json({ dues: items, pendingCount: pendingPayments.length });
  })
  .catch((error) => res.status(500).send(error.message));
};

// GET /api/dues/roster?duesId= (treasurer): per-member status for one item
exports.get_dues_roster = function(req, res) {
  const { duesId } = req.query;

  Promise.all([
    db().ref(`/dues/${duesId}`).once('value'),
    db().ref('/payments').orderByChild('duesId').equalTo(duesId || '').once('value'),
    db().ref('/users').once('value')
  ])
  .then(([duesSnap, paymentsSnap, usersSnap]) => {
    if (!duesSnap.exists()) {
      return res.sendStatus(404);
    }
    const dues = Object.assign({ id: duesSnap.key }, duesSnap.val());
    const payments = snapshotToArray(paymentsSnap);
    const users = usersSnap.val() || {};

    const roster = Object.keys(dues.members || {})
      .map((name) => {
        const user = users[name];
        return Object.assign({
          displayName: name,
          name: user ? fullName(user) : name,
          photoURL: user ? user.photoURL : ''
        }, memberLine(dues, name, payments));
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    res.json({ dues: publicDues(dues), roster });
  })
  .catch((error) => res.status(500).send(error.message));
};

// GET /api/dues/pending (treasurer): payments waiting on review
exports.get_pending_payments = function(req, res) {
  Promise.all([
    db().ref('/payments').orderByChild('status').equalTo('pending').once('value'),
    db().ref('/dues').once('value'),
    db().ref('/users').once('value')
  ])
  .then(([paymentsSnap, duesSnap, usersSnap]) => {
    const dues = duesSnap.val() || {};
    const users = usersSnap.val() || {};
    const payments = snapshotToArray(paymentsSnap)
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((p) => Object.assign(p, {
        name: users[p.displayName] ? fullName(users[p.displayName]) : p.displayName,
        duesTitle: dues[p.duesId] ? dues[p.duesId].title : 'Deleted dues'
      }));
    res.json(payments);
  })
  .catch((error) => res.status(500).send(error.message));
};

// PUT /api/dues (treasurer): create a dues item and assign it
exports.create_dues = function(req, res) {
  const { title, description, amount, dueDate, statuses } = req.body;
  const cents = toCents(amount);
  const cleanTitle = cleanText(title, 80);
  const appliesTo = (Array.isArray(statuses) ? statuses : ['active'])
    .filter((s) => DUES_STATUSES.includes(s));

  if (!cleanTitle || cents === null || !isDate(dueDate) || appliesTo.length === 0) {
    return res.status(400).send('Give the dues a title, an amount, a due date and at least one group.');
  }

  db().ref('/users').once('value')
  .then((usersSnap) => {
    const members = {};
    usersSnap.forEach((user) => {
      if (appliesTo.includes(user.val().status)) {
        members[user.key] = true;
      }
    });

    if (Object.keys(members).length === 0) {
      return res.status(400).send('Nobody is in the groups you picked.');
    }

    return db().ref('/dues').push({
      title: cleanTitle,
      description: cleanText(description, 500),
      amount: cents,
      dueDate,
      members,
      createdBy: req.viewer.displayName,
      createdAt: Date.now()
    }).then((ref) => res.json({ id: ref.key, memberCount: Object.keys(members).length }));
  })
  .catch((error) => res.status(500).send(error.message));
};

// PUT /api/dues/update (treasurer): edit title, description, amount, due date
exports.update_dues = function(req, res) {
  const { duesId, title, description, amount, dueDate } = req.body;
  const updates = {};

  if (title !== undefined) {
    const cleanTitle = cleanText(title, 80);
    if (!cleanTitle) return res.status(400).send('Title can\'t be empty.');
    updates.title = cleanTitle;
  }
  if (description !== undefined) updates.description = cleanText(description, 500);
  if (amount !== undefined) {
    const cents = toCents(amount);
    if (cents === null) return res.status(400).send('Enter a valid amount.');
    updates.amount = cents;
  }
  if (dueDate !== undefined) {
    if (!isDate(dueDate)) return res.status(400).send('Enter a valid due date.');
    updates.dueDate = dueDate;
  }

  const ref = db().ref(`/dues/${duesId}`);
  ref.once('value')
  .then((snap) => {
    if (!snap.exists()) return res.sendStatus(404);
    return ref.update(updates).then(() => res.sendStatus(200));
  })
  .catch((error) => res.status(500).send(error.message));
};

// DELETE /api/dues (treasurer). Refused once money has been confirmed against
// it, so the payment record is never orphaned.
exports.delete_dues = function(req, res) {
  const { duesId } = req.body;

  db().ref('/payments').orderByChild('duesId').equalTo(duesId || '').once('value')
  .then((payments) => {
    const items = snapshotToArray(payments);
    if (items.some((p) => p.status === 'confirmed')) {
      return res.status(400).send('Payments have been confirmed for these dues, so they can\'t be deleted.');
    }
    const updates = { [`/dues/${duesId}`]: null };
    items.forEach((p) => { updates[`/payments/${p.id}`] = null; });
    return db().ref().update(updates).then(() => res.sendStatus(200));
  })
  .catch((error) => res.status(500).send(error.message));
};

// PUT /api/dues/members (treasurer): add or remove someone from a dues item
exports.set_dues_member = function(req, res) {
  const { duesId, memberName, included } = req.body;
  const ref = db().ref(`/dues/${duesId}/members/${memberName}`);

  db().ref(`/users/${memberName}`).once('value')
  .then((user) => {
    if (!user.exists()) return res.sendStatus(404);
    return ref.set(included ? true : null).then(() => res.sendStatus(200));
  })
  .catch((error) => res.status(500).send(error.message));
};

// PUT /api/dues/waive (treasurer)
exports.set_waiver = function(req, res) {
  const { duesId, memberName, waived } = req.body;

  db().ref(`/dues/${duesId}/members/${memberName}`).once('value')
  .then((member) => {
    if (!member.exists()) return res.sendStatus(404);
    return db().ref(`/dues/${duesId}/waived/${memberName}`)
      .set(waived ? true : null)
      .then(() => res.sendStatus(200));
  })
  .catch((error) => res.status(500).send(error.message));
};

// PUT /api/dues/payment
// A member reports their own payment (pending). A treasurer can record a
// payment for anyone, which is confirmed straight away.
exports.create_payment = function(req, res) {
  const { displayName } = req.viewer;
  const { duesId, amount, method, note } = req.body;
  const cents = toCents(amount);
  const memberName = req.body.memberName || displayName;

  if (cents === null || !METHODS.includes(method)) {
    return res.status(400).send('Enter an amount and how it was paid.');
  }

  Promise.all([
    isTreasurer(displayName),
    db().ref(`/dues/${duesId}`).once('value')
  ])
  .then(([treasurer, duesSnap]) => {
    if (memberName !== displayName && !treasurer) {
      return res.sendStatus(403);
    }
    if (!duesSnap.exists() || !(duesSnap.val().members || {})[memberName]) {
      return res.status(404).send('Those dues aren\'t assigned to this member.');
    }

    const payment = {
      duesId,
      displayName: memberName,
      amount: cents,
      method,
      note: cleanText(note, 200),
      status: treasurer ? 'confirmed' : 'pending',
      reportedBy: displayName,
      createdAt: Date.now()
    };
    if (treasurer) {
      payment.reviewedBy = displayName;
      payment.reviewedAt = Date.now();
    }

    return db().ref('/payments').push(payment)
      .then((ref) => res.json({ id: ref.key, status: payment.status }));
  })
  .catch((error) => res.status(500).send(error.message));
};

// PUT /api/dues/payment/review (treasurer): confirm or reject a pending payment
exports.review_payment = function(req, res) {
  const { paymentId, decision } = req.body;

  if (!['confirmed', 'rejected'].includes(decision)) {
    return res.sendStatus(400);
  }

  const ref = db().ref(`/payments/${paymentId}`);
  ref.once('value')
  .then((payment) => {
    if (!payment.exists()) return res.sendStatus(404);
    if (payment.val().status !== 'pending') {
      return res.status(400).send('This payment was already reviewed.');
    }
    return ref.update({
      status: decision,
      reviewedBy: req.viewer.displayName,
      reviewedAt: Date.now()
    }).then(() => res.sendStatus(200));
  })
  .catch((error) => res.status(500).send(error.message));
};

// DELETE /api/dues/payment: members can withdraw their own pending report;
// treasurers can remove any payment (e.g. one recorded by mistake)
exports.delete_payment = function(req, res) {
  const { displayName } = req.viewer;
  const { paymentId } = req.body;
  const ref = db().ref(`/payments/${paymentId}`);

  Promise.all([ref.once('value'), isTreasurer(displayName)])
  .then(([payment, treasurer]) => {
    if (!payment.exists()) return res.sendStatus(404);
    const p = payment.val();
    const ownPending = p.displayName === displayName && p.status === 'pending';
    if (!treasurer && !ownPending) return res.sendStatus(403);
    return ref.remove().then(() => res.sendStatus(200));
  })
  .catch((error) => res.status(500).send(error.message));
};

// PUT /api/dues/settings (treasurer): where members send money
exports.update_settings = function(req, res) {
  const venmoHandle = cleanText(req.body.venmoHandle, 40).replace(/^@/, '');
  const zelleContact = cleanText(req.body.zelleContact, 80);

  db().ref('/settings/dues').set({ venmoHandle, zelleContact })
  .then(() => res.sendStatus(200))
  .catch((error) => res.status(500).send(error.message));
};

exports.METHODS = METHODS;
exports.DUES_STATUSES = DUES_STATUSES;
