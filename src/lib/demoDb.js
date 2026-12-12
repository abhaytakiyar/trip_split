// Local-only storage used when Firebase isn't configured, so the app can be tried instantly.
import { meAsMember, uid8 } from './firestoreDb';

export { meAsMember, uid8 };

const KEY = 'tripsplit-demo-v1';
export const DEMO_UID = 'demo-user';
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
        budget: 60000, joinCode: 'GOA26X', createdBy: DEMO_UID, memberUids: [DEMO_UID, 'u-rahul', 'u-priya'], members
      }
    },
    expenses: { [tripId]: Object.fromEntries(expenses.map((x) => [x.id, x])) }
  };
}

let state = (() => {
  try { return JSON.parse(localStorage.getItem(KEY)) || seed(); } catch { return seed(); }
})();
localStorage.setItem(KEY, JSON.stringify(state));

function commit() {
  localStorage.setItem(KEY, JSON.stringify(state));
  listeners.forEach((fn) => fn());
}

function subscribe(fn) {
  listeners.add(fn);
  setTimeout(fn, 0);
  return () => listeners.delete(fn);
}

const clone = (x) => JSON.parse(JSON.stringify(x));

export const watchMyTrips = (uid, cb) => subscribe(() =>
  cb(Object.values(state.trips).filter((t) => t.memberUids.includes(uid)).map(clone)
    .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''))));

export const watchTrip = (tripId, cb) => subscribe(() => cb(state.trips[tripId] ? clone(state.trips[tripId]) : null));

export const watchExpenses = (tripId, cb) => subscribe(() =>
  cb(Object.values(state.expenses[tripId] || {}).map(clone)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0))));

export async function createTrip(user, data, extraNames = []) {
  const id = uid8() + uid8();
  const members = [meAsMember(user), ...extraNames.filter(Boolean).map((name) => ({ id: uid8(), name, uid: null, photo: null, upi: '' }))];
  state.trips[id] = { ...data, id, joinCode: uid8().slice(0, 6).toUpperCase(), createdBy: user.uid, memberUids: [user.uid], members };
  state.expenses[id] = {};
  commit();
  return id;
}

export async function updateTrip(tripId, data) {
  state.trips[tripId] = { ...state.trips[tripId], ...data };
  commit();
}

export async function deleteTrip(trip) {
  delete state.trips[trip.id];
  delete state.expenses[trip.id];
  commit();
}

export async function lookupCode(code) {
  const t = Object.values(state.trips).find((x) => x.joinCode === code.trim().toUpperCase());
  return t ? clone(t) : null;
}

export async function joinTrip(tripId, user, claimMemberId) {
  const t = state.trips[tripId];
  if (t.memberUids.includes(user.uid)) return;
  const idx = t.members.findIndex((m) => m.id === claimMemberId && !m.uid);
  if (idx >= 0) t.members[idx] = { ...t.members[idx], uid: user.uid };
  else t.members.push(meAsMember(user));
  t.memberUids.push(user.uid);
  commit();
}

export async function addExpense(tripId, data) {
  const id = uid8();
  (state.expenses[tripId] ||= {})[id] = { ...data, id, createdAt: Date.now() };
  commit();
}

export async function updateExpense(tripId, id, data) {
  state.expenses[tripId][id] = { ...state.expenses[tripId][id], ...data };
  commit();
}

export async function deleteExpense(tripId, id) {
  delete state.expenses[tripId][id];
  commit();
}

export async function addExpensesBulk(tripId, list) {
  list.forEach((e) => { const id = uid8(); (state.expenses[tripId] ||= {})[id] = { ...e, id, createdAt: Date.now() }; });
  commit();
}
