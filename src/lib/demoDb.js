// Local-only storage used when Firebase isn't configured, so the app can be tried instantly.
import { meAsMember, uid8 } from './firestoreDb';
import { DEMO_UID, initialDemoProfile, updateDemoProfile } from './demoProfile';
import { canManageTrip, checkMemberLimit, tripIsReadOnly, tripRole } from './permissions';
import { validateLocation } from '../explore/geo';
import { autoEndDateUpdate, splitwiseDateUpdates } from './tripDates';
import { amountInCents } from './payments';
import { expenseSettlementProgress } from './balances';
import { todayISO } from './format';
import { tripChangeTypes } from './tripActivity';
import { reassignGuestTransaction } from './guestReassignment';
import { validateItineraryDay } from '../explore/itinerary';

export { meAsMember, uid8, DEMO_UID };

const KEY = 'tripsplit-demo-v1';
const listeners = new Set();

function seed() {
  const today = new Date();
  const iso = (offset) => new Date(today.getTime() + offset * 86400000).toISOString().slice(0, 10);
  const me = { id: 'm-me', name: 'Abhay', uid: DEMO_UID, photo: null, upi: 'abhay@okicici' };
  const friends = [
    { id: 'm-rahul', name: 'Rahul', uid: 'u-rahul', photo: null, upi: 'rahul@ybl' },
    { id: 'm-priya', name: 'Priya', uid: 'u-priya', photo: null, upi: '' },
    { id: 'm-karan', name: 'Karan', uid: null, photo: null, upi: '' }
  ];
  const members = [me, ...friends];
  const all = Object.fromEntries(members.map((m) => [m.id, 1]));
  const tripId = 'goa-demo';
  const e = (title, amount, paidBy, day, category, extra = {}) => ({
    id: uid8(), type: 'expense', title, amount, paidBy, date: iso(day), category, splitType: 'equal', splits: all,
    personal: false, flagged: false, flagReasons: [], source: 'manual', note: '', createdAt: Date.now(), ...extra
  });
  const expenses = [
    e('IndiGo flights BLR → GOI', 18400, 'm-me', -2, 'flights'),
    e('Zostel Anjuna (3 nights)', 9600, 'm-rahul', -2, 'stay'),
    e('Thalassa dinner', 5240, 'm-priya', -2, 'food'),
    e('Scooty rental x2', 1800, 'm-karan', -1, 'transport'),
    e('Petrol', 600, 'm-karan', -1, 'fuel'),
    e('Curlies beach shack', 3150, 'm-me', -1, 'drinks', { source: 'statement' }),
    e('Parasailing at Calangute', 4800, 'm-rahul', -1, 'activity'),
    e('Fish thali lunch', 1320, 'm-priya', 0, 'food'),
    e('Netflix Com', 649, 'm-me', 0, 'other', { source: 'statement', flagged: true, flagReasons: ['Subscription'] }),
    e('Uber to Panjim', 420, 'm-me', 0, 'transport', { source: 'statement' }),
    { id: uid8(), type: 'settlement', title: 'Settlement', amount: 2000, paidBy: 'm-karan', to: 'm-me', date: iso(0), category: 'other', splits: {}, createdAt: Date.now() }
  ];
  return {
    trips: {
      [tripId]: {
        id: tripId, name: 'Goa Gang 2026', emoji: '🏖️', theme: 3, currency: 'INR', startDate: iso(-2), endDate: iso(2),
        budget: 60000, joinCode: 'GOA26X', createdBy: DEMO_UID, ownerId: DEMO_UID, adminUids: [], memberUids: [DEMO_UID, 'u-rahul', 'u-priya'], members
      }
    },
    expenses: { [tripId]: Object.fromEntries(expenses.map((x) => [x.id, x])) }
  };
}

function addFeatureTrip(data) {
  if (data.featureTripSeeded) return;
  let tripId = 'feature-test-demo';
  for (let i = 1; data.trips[tripId] || data.expenses[tripId]; i++) tripId = `feature-test-demo-${i}`;
  const today = new Date();
  const iso = (offset) => new Date(today.getTime() + offset * 86400000).toISOString().slice(0, 10);
  const members = [
    { id: 'test-owner', name: 'Trip owner', uid: DEMO_UID, photo: null, upi: '' },
    { id: 'test-admin', name: 'Aisha', uid: 'demo-admin', photo: null, upi: '' },
    { id: 'test-member', name: 'Rohan', uid: 'demo-member', photo: null, upi: '' },
    { id: 'test-placeholder', name: 'Maya', uid: null, photo: null, upi: '' }
  ];
  const all = Object.fromEntries(members.map((member) => [member.id, 1]));
  const expense = (id, title, amount, paidBy, day, category, extra = {}) => ({
    id, type: 'expense', title, amount, paidBy, date: iso(day), category, splitType: 'equal', splits: all,
    personal: false, flagged: false, flagReasons: [], source: 'manual', note: '', createdBy: DEMO_UID,
    createdAt: today.getTime() + day * 86400000, ...extra
  });
  const expenses = [
    expense('test-flights', 'Train tickets', 6400, 'test-owner', -3, 'flights'),
    expense('test-hotel', 'Mountain homestay', 12000, 'test-admin', -3, 'stay', { createdBy: 'demo-admin' }),
    expense('test-dinner', 'Dinner - exact split', 4800, 'test-member', -2, 'food', {
      splitType: 'exact', splits: { 'test-owner': 2000, 'test-admin': 1600, 'test-member': 1200 }, createdBy: 'demo-member'
    }),
    expense('test-taxi', 'Taxi - split by shares', 3600, 'test-owner', -2, 'transport', {
      splitType: 'shares', splits: { 'test-owner': 2, 'test-admin': 1, 'test-member': 1 }
    }),
    expense('test-fuel', 'Fuel stop', 1400, 'test-placeholder', -1, 'fuel'),
    expense('test-activity', 'Rafting adventure', 5000, 'test-admin', -1, 'activity', { createdBy: 'demo-admin' }),
    expense('test-import', 'Grocery store', 1800, 'test-owner', 0, 'groceries', {
      source: 'statement', rawDescription: 'Sample imported grocery transaction'
    }),
    expense('test-flag', 'Streaming subscription', 499, 'test-owner', 0, 'other', {
      source: 'statement', rawDescription: 'Sample imported subscription', flagged: true, flagReasons: ['Subscription']
    }),
    expense('test-personal', 'Personal souvenirs', 850, 'test-member', 0, 'shopping', {
      personal: true, splits: {}, createdBy: 'demo-member'
    }),
    {
      id: 'test-settlement', type: 'settlement', title: 'Settlement', amount: 1000, paidBy: 'test-member',
      to: 'test-owner', date: iso(0), category: 'other', splits: {}, note: 'Example historical payment',
      createdBy: 'demo-member', createdAt: today.getTime()
    }
  ];
  const codes = new Set(Object.values(data.trips).map((trip) => trip.joinCode));
  let joinCode = 'TEST26';
  for (let i = 0; codes.has(joinCode); i++) joinCode = `T${i.toString(36).toUpperCase().padStart(5, '0')}`;
  data.trips[tripId] = {
    id: tripId, name: 'Feature Test Trip', emoji: '🏔️', theme: 2, currency: 'INR',
    startDate: iso(-3), endDate: iso(3), budget: 48000, joinCode,
    createdBy: DEMO_UID, ownerId: DEMO_UID, adminUids: ['demo-admin'],
    memberUids: [DEMO_UID, 'demo-admin', 'demo-member'], members
  };
  data.expenses[tripId] = Object.fromEntries(expenses.map((entry) => [entry.id, entry]));
  data.featureTripSeeded = true;
}

let state = (() => {
  try { return JSON.parse(localStorage.getItem(KEY)) || seed(); } catch { return seed(); }
})();
addFeatureTrip(state);
for (const trip of Object.values(state.trips)) {
  if (!trip.ownerId && trip.createdBy === DEMO_UID) {
    trip.ownerId = DEMO_UID;
    trip.adminUids = [];
  }
}
localStorage.setItem(KEY, JSON.stringify(state));

function commit(nextState = state) {
  localStorage.setItem(KEY, JSON.stringify(nextState));
  state = nextState;
  listeners.forEach((fn) => fn());
}

function subscribe(fn) {
  listeners.add(fn);
  setTimeout(fn, 0);
  return () => listeners.delete(fn);
}

const clone = (x) => JSON.parse(JSON.stringify(x));

export function watchDemoProfile(user, cb) {
  if (user.uid !== DEMO_UID) throw new Error('Only the demo user can access this profile');
  return subscribe(() => cb(clone(initialDemoProfile(state, user))));
}

function demoMember(user) {
  const member = meAsMember(user);
  return user.uid === DEMO_UID ? { ...member, ...initialDemoProfile(state, user) } : member;
}

export const watchMyTrips = (uid, cb) => subscribe(() =>
  cb(Object.values(state.trips).filter((t) => !t.deleted && t.memberUids.includes(uid)).map(clone)
    .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''))));

export const watchTrip = (tripId, cb) => subscribe(() => cb(state.trips[tripId] ? clone(state.trips[tripId]) : null));

export const watchExpenses = (tripId, cb) => subscribe(() =>
  cb(Object.values(state.expenses[tripId] || {}).filter((e) => !e.deleted).map(clone)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0))));

export const watchItinerary = (tripId, cb) => subscribe(() => cb(clone(state.itinerary?.[tripId] || {})));
export async function updateItineraryDay(tripId, date, before, stops) {
  const trip = state.trips[tripId];
  if (!tripRole(trip, DEMO_UID) || tripIsReadOnly(trip)) throw new Error('You are no longer able to edit this itinerary.');
  validateItineraryDay(date, stops);
  const current = state.itinerary?.[tripId]?.[date] || [];
  if (JSON.stringify(current) !== JSON.stringify(before)) throw new Error('This day changed. Review the latest itinerary and try again.');
  state.itinerary ||= {};
  state.itinerary[tripId] ||= {};
  state.itinerary[tripId][date] = clone(stops);
  commit();
}

export const watchPayments = (tripId, cb) => subscribe(() => cb(Object.values(state.payments?.[tripId] || {}).map(clone)));

function recalculateAutoEndDate(tripId) {
  const trip = state.trips[tripId];
  if (!trip || (trip.endDateAuto !== true && trip.endDate)) return;
  const update = autoEndDateUpdate({ ...trip, endDateAuto: true }, Object.values(state.expenses[tripId] || {}));
  if (update) state.trips[tripId] = { ...trip, ...update };
}

export const watchTripActivity = (tripId, cb) => subscribe(() =>
  cb(Object.values(state.activity?.[tripId] || {}).map(clone).sort((a, b) => b.createdAt - a.createdAt).slice(0, 50)));

function addActivity(tripId, type, target = state) {
  const id = uid8() + uid8();
  target.activity ||= {};
  target.activity[tripId] ||= {};
  target.activity[tripId][id] = { id, type, actorUid: DEMO_UID, createdAt: Date.now() };
}

export async function recordPayment(trip, user, debt) {
  const current = state.trips[trip.id];
  const payer = current?.members.find((member) => member.id === debt.from && member.uid === user.uid);
  const recipient = current?.members.find((member) => member.id === debt.to && member.uid && current.memberUids.includes(member.uid));
  const amountCents = amountInCents(debt.amount);
  if (!payer || !recipient || payer.uid === recipient.uid || !current.memberUids.includes(user.uid)) throw new Error('Both payer and recipient must be active trip members.');
  if (amountCents === null || amountCents <= 0 || amountCents >= 10000000000) throw new Error('Enter a valid payment amount.');
  const id = uid8();
  state.payments ||= {};
  state.payments[trip.id] ||= {};
  state.payments[trip.id][id] = { id, paidBy: payer.id, to: recipient.id, payerUid: payer.uid, recipientUid: recipient.uid,
    amountCents, amount: amountCents / 100, date: todayISO(), status: 'pending', createdAt: Date.now() };
  addActivity(trip.id, 'payment_recorded');
  commit();
}

export async function recordExpenseSettlement(trip, expense, user, debt) {
  const current = state.trips[trip.id];
  const payer = current?.members.find((member) => member.id === debt.from && member.uid === user.uid);
  const recipient = current?.members.find((member) => member.id === debt.to && member.uid && current.memberUids.includes(member.uid));
  const currentExpense = state.expenses[trip.id]?.[expense.id];
  const amountCents = amountInCents(debt.amount);
  if (!current || !current.memberUids.includes(user.uid) || !payer || !recipient || payer.uid === recipient.uid || !currentExpense || currentExpense.deleted) {
    throw new Error('Both payer and recipient must be active trip members and the expense must still exist.');
  }
  if (amountCents === null || amountCents <= 0) throw new Error('Enter a valid partial settlement amount.');
  const transactionId = debt.idempotencyKey || `${uid8()}${uid8()}`;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(transactionId)) throw new Error('Invalid settlement request ID.');
  state.payments ||= {};
  state.payments[trip.id] ||= {};
  const existing = state.payments[trip.id][transactionId];
  if (existing) {
    if (existing.expenseId === expense.id && existing.payerUid === user.uid && existing.amountCents === amountCents) return transactionId;
    throw new Error('This settlement request ID is already in use.');
  }
  const progress = expenseSettlementProgress(current.members, currentExpense, Object.values(state.payments[trip.id]));
  const outstanding = progress?.availableDebts.find((item) => item.from === payer.id && item.to === recipient.id);
  if (!outstanding || amountCents > amountInCents(outstanding.amount)) throw new Error('The amount exceeds what is still owed for this expense.');
  state.payments[trip.id][transactionId] = {
    id: transactionId, kind: 'expense_settlement', expenseId: expense.id, transactionId, idempotencyKey: transactionId,
    paidBy: payer.id, to: recipient.id, payerUid: user.uid, recipientUid: recipient.uid,
    fromIndex: current.members.indexOf(payer), toIndex: current.members.indexOf(recipient),
    amountCents, amount: amountCents / 100, date: todayISO(), status: 'pending', createdAt: Date.now()
  };
  addActivity(trip.id, 'payment_recorded');
  commit();
  return transactionId;
}

export async function reviewPayment(tripId, paymentId, uid, confirmed) {
  const payment = state.payments?.[tripId]?.[paymentId];
  if (!payment || payment.status !== 'pending' || uid !== DEMO_UID || payment.recipientUid !== uid
    || !state.trips[tripId]?.memberUids.includes(uid)) throw new Error('Only the active recipient can review a pending payment.');
  payment.status = confirmed ? 'confirmed' : 'rejected';
  payment.reviewedBy = uid;
  payment.reviewedAt = Date.now();
  if (confirmed) addActivity(tripId, 'payment_confirmed');
  commit();
}

export async function withdrawPayment(tripId, paymentId, uid) {
  const payment = state.payments?.[tripId]?.[paymentId];
  const trip = state.trips[tripId];
  if (!payment || payment.status !== 'pending' || uid !== DEMO_UID || payment.payerUid !== uid
    || !trip || trip.deleted || !trip.memberUids.includes(uid)) {
    throw new Error('Only the active payer can withdraw a pending payment request.');
  }
  payment.status = 'withdrawn';
  payment.withdrawnBy = uid;
  payment.withdrawnAt = Date.now();
  commit();
}

export async function reversePayment(tripId, paymentId, uid, reason = '') {
  const payment = state.payments?.[tripId]?.[paymentId];
  const trip = state.trips[tripId];
  const canManage = trip && canManageTrip(tripRole(trip, uid));
  if (!payment || payment.kind !== 'expense_settlement' || payment.status !== 'confirmed'
    || uid !== DEMO_UID || (!canManage && payment.payerUid !== uid && payment.recipientUid !== uid)) {
    throw new Error('Only a payment participant or trip manager can reverse a confirmed expense settlement.');
  }
  payment.status = 'reversed';
  payment.reversedBy = uid;
  payment.reversedAt = Date.now();
  payment.reverseReason = String(reason).slice(0, 200);
  commit();
}

export async function createTrip(user, data, extraNames = []) {
  validateLocation(data);
  if (data.locations?.length) throw new Error('Add places after creating your trip.');
  const id = uid8() + uid8();
  const members = [demoMember(user), ...extraNames.filter(Boolean).map((name) => ({ id: uid8(), name, uid: null, photo: null, upi: '' }))];
  checkMemberLimit(members.length);
  state.trips[id] = { ...data, id, joinCode: uid8().slice(0, 6).toUpperCase(), createdBy: user.uid, ownerId: user.uid, adminUids: [], memberUids: [user.uid], members };
  state.expenses[id] = {};
  commit();
  return id;
}

export async function updateTrip(tripId, data) {
  const trip = state.trips[tripId];
  if (!trip || trip.deleted || !trip.memberUids?.includes(DEMO_UID)) throw new Error('You are not a member of this trip');
  if (data.deleted) throw new Error('Only the owner can delete this trip');
  if (['lat', 'lng', 'placeName', 'tag', 'locations'].some((key) => key in data)) {
    if (tripIsReadOnly(trip) || !canManageTrip(tripRole(trip, DEMO_UID))) throw new Error('Only an owner or admin can edit trip locations.');
    validateLocation(data);
  }
  tripChangeTypes(trip, data).forEach((type) => addActivity(tripId, type));
  state.trips[tripId] = { ...trip, ...data };
  commit();
}

export async function updateDemoAccountProfile(uid, profile) {
  commit(updateDemoProfile(state, uid, profile));
}

export async function updateDemoTripProfileOverride(tripId, uid, override) {
  if (uid !== DEMO_UID) throw new Error('Only the demo user can edit this profile');
  const trip = state.trips[tripId];
  if (!trip || trip.deleted || !trip.memberUids?.includes(uid)) throw new Error('You are not a member of this trip');
  const members = trip.members.map((member) => member.uid === uid
    ? (override ? { ...member, profileImageOverride: override } : { ...member, profileImageOverride: null })
    : member);
  commit({ ...state, trips: { ...state.trips, [tripId]: { ...trip, members } } });
}

export async function deleteTrip(tripId) {
  const trip = state.trips[tripId];
  if (!trip || trip.deleted) throw new Error('Trip not found');
  if (trip.ownerId !== DEMO_UID) throw new Error('Only the owner can delete this trip');
  Object.assign(trip, { deleted: true, deletedAt: Date.now(), deletedBy: DEMO_UID });
  commit();
}

export async function lookupCode(code) {
  const normalized = code.trim().toUpperCase();
  const t = Object.values(state.trips).find((x) => !x.deleted
    && (x.joinCode === normalized || x.shortCode === normalized));
  return t ? clone(t) : null;
}

export async function joinTrip(tripId, user, claimMemberId) {
  const t = state.trips[tripId];
  if (!t || t.deleted) throw new Error('Trip not found');
  if (t.memberUids.includes(user.uid)) return;
  checkMemberLimit(t.members.length);
  checkMemberLimit(t.memberUids.length + 1);
  const idx = t.members.findIndex((m) => m.id === claimMemberId && !m.uid);
  if (idx >= 0) t.members[idx] = { ...t.members[idx], uid: user.uid, ...(user.uid === DEMO_UID ? initialDemoProfile(state, user) : {}) };
  else { checkMemberLimit(t.members.length + 1); t.members.push(demoMember(user)); }
  t.memberUids.push(user.uid);
  addActivity(tripId, 'member_joined');
  commit();
}

export async function addExpense(tripId, data) {
  const id = uid8();
  (state.expenses[tripId] ||= {})[id] = { ...data, id, createdAt: Date.now() };
  recalculateAutoEndDate(tripId);
  addActivity(tripId, 'expense_added');
  commit();
}

export async function updateExpense(tripId, id, data) {
  state.expenses[tripId][id] = { ...state.expenses[tripId][id], ...data };
  recalculateAutoEndDate(tripId);
  addActivity(tripId, 'expense_updated');
  commit();
}

export async function deleteExpense(tripId, id) {
  state.expenses[tripId][id].deleted = true;
  recalculateAutoEndDate(tripId);
  addActivity(tripId, 'expense_deleted');
  commit();
}

export async function changeTripAccess(tripId, action, targetUid) {
  const trip = state.trips[tripId];
  if (!trip.memberUids.includes(targetUid)) throw new Error('Member is no longer active');
  const admins = trip.adminUids || [];
  if (action === 'promote') trip.adminUids = [...new Set([...admins, targetUid])];
  else if (action === 'demote') trip.adminUids = admins.filter((uid) => uid !== targetUid);
  else if (action === 'transfer') {
    trip.adminUids = [...new Set([...admins.filter((uid) => uid !== targetUid), trip.ownerId])];
    trip.ownerId = targetUid;
  } else if (action === 'remove' || action === 'leave') {
    trip.memberUids = trip.memberUids.filter((uid) => uid !== targetUid);
    trip.adminUids = admins.filter((uid) => uid !== targetUid);
    addActivity(tripId, 'member_removed');
  } else throw new Error('Unknown membership action');
  commit();
}

export async function reassignGuestTransactions(tripId, sourceId, targetId) {
  const trip = state.trips[tripId];
  if (!trip || !canManageTrip(tripRole(trip, DEMO_UID))) throw new Error('Only an owner or admin can reassign transactions.');
  checkMemberLimit(trip.members.length);
  if (!trip.members.some((member) => member.id === sourceId && !member.uid)
    || !trip.members.some((member) => member.id === targetId && member.uid && trip.memberUids.includes(member.uid))) {
    throw new Error('Choose an unclaimed guest and an active member.');
  }
  if (Object.values(state.payments?.[tripId] || {}).some((payment) => payment.paidBy === sourceId || payment.to === sourceId)) {
    throw new Error('A payment references this guest and needs manual review before reassignment.');
  }
  const expenses = { ...(state.expenses[tripId] || {}) };
  let count = 0;
  for (const [id, expense] of Object.entries(expenses)) {
    const updated = reassignGuestTransaction(expense, sourceId, targetId);
    if (updated) { expenses[id] = updated; count++; }
  }
  if (count > 450) throw new Error('This trip has more than 450 affected transactions. Reassignment was not applied.');
  const next = { ...state, expenses: { ...state.expenses, [tripId]: expenses },
    activity: { ...state.activity, [tripId]: { ...state.activity?.[tripId] } } };
  if (count) addActivity(tripId, 'expense_updated', next);
  commit(next);
  return count;
}

export async function addExpensesBulk(tripId, list, guests = [], options = {}) {
  const trip = state.trips[tripId];
  if (trip) checkMemberLimit(trip.members.length + guests.length);
  const isSplitwise = Object.prototype.hasOwnProperty.call(options, 'splitwiseDateRange');
  if (isSplitwise && list.length > 450) throw new Error('Import at most 450 Splitwise expenses');
  const dateUpdates = isSplitwise ? splitwiseDateUpdates(trip, options.splitwiseDateRange, DEMO_UID) : {};
  if (isSplitwise && (dateUpdates.startDate || dateUpdates.endDate)) dateUpdates.endDateAuto = false;
  if (guests.length && (!trip || !canManageTrip(tripRole(trip, DEMO_UID)))) throw new Error('Only trip owners and admins can add guests');
  if (guests.length && (!list.length || list.length > 450)) throw new Error('Import between 1 and 450 expenses with guests');
  const expenses = { ...(state.expenses[tripId] || {}) };
  list.forEach((e) => { const id = uid8(); expenses[id] = { ...e, id, createdAt: Date.now() }; });
  const tripUpdates = { ...dateUpdates };
  if (Object.keys(tripUpdates).length === 0) {
    const nextTrip = trip && (trip.endDateAuto === true || !trip.endDate)
      ? { ...trip, endDateAuto: true } : null;
    const update = autoEndDateUpdate(nextTrip, [...Object.values(expenses)]);
    if (update) tripUpdates.endDate = update.endDate;
  }
  if (guests.length) tripUpdates.members = [...trip.members, ...guests];
  const trips = Object.keys(tripUpdates).length ? { ...state.trips, [tripId]: { ...trip, ...tripUpdates } } : state.trips;
  const next = { ...state, trips, expenses: { ...state.expenses, [tripId]: expenses },
    activity: { ...state.activity, [tripId]: { ...state.activity?.[tripId] } } };
  if (list.length) addActivity(tripId, 'expense_added', next);
  if (guests.length) addActivity(tripId, 'member_joined', next);
  if (dateUpdates.startDate || dateUpdates.endDate) addActivity(tripId, 'trip_updated', next);
  commit(next);
}
