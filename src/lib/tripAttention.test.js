import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { balanceNoticeKey, loadViewedBalances, saveViewedBalance, tripAttention } from './tripAttention.js';

const trip = {
  id: 'trip', ownerId: 'owner', memberUids: ['owner', 'other'], adminUids: [],
  members: [{ id: 'me', uid: 'owner' }, { id: 'other', uid: 'other' }]
};
const expense = {
  id: 'e1', type: 'expense', amount: 100, paidBy: 'me',
  splits: { me: 1, other: 1 }, flagged: true
};

test('summarizes actionable trip activity and overlays pending drafts on balances', () => {
  const result = tripAttention({
    trip, uid: 'owner', expenses: [expense],
    payments: [
      { id: 'p1', status: 'pending', recipientUid: 'owner', amount: 20 },
      { id: 'p2', status: 'pending', recipientUid: 'other', amount: 10 },
      { id: 'p3', status: 'confirmed', paidBy: 'other', to: 'me', amount: 10 }
    ],
    requests: [{ uid: 'new' }],
    drafts: [
      { tripId: 'trip', expenseId: 'e1', status: 'pending', action: 'update', data: { amount: 120 } },
      { tripId: 'trip', expenseId: 'e2', status: 'conflict' },
      { tripId: 'another', expenseId: 'e3', status: 'pending' }
    ]
  });
  assert.deepEqual(result, { requests: 1, payments: 1, sync: 1, syncReview: 1, flagged: 1, net: 50 });
});

test('does not imply a settled balance before both expense and payment data load', () => {
  const result = tripAttention({ trip, uid: 'owner', expenses: [expense], payments: null, requests: [], drafts: [] });
  assert.equal(result.net, null);
  assert.equal(result.flagged, 1);
});

test('only managers see join requests and settled users have no balance badge', () => {
  const result = tripAttention({
    trip, uid: 'other', expenses: [], payments: [], requests: [{ uid: 'new' }], drafts: []
  });
  assert.equal(result.requests, 0);
  assert.equal(result.net, null);
});

test('read-only trips do not show actions that cannot be reviewed', () => {
  const largeTrip = { ...trip, members: [...trip.members, ...Array.from({ length: 9 }, (_, i) => ({ id: `m${i}` }))] };
  const result = tripAttention({
    trip: largeTrip, uid: 'owner', expenses: [], requests: [{ uid: 'new' }], drafts: [],
    payments: [{ status: 'pending', recipientUid: 'owner' }]
  });
  assert.equal(result.requests, 0);
  assert.equal(result.payments, 0);
});

test('viewed credit notices are stored per account and trip and change with the balance', () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const key = balanceNoticeKey('INR', 50);
  saveViewedBalance(storage, 'owner', {}, 'trip', key);
  const viewed = loadViewedBalances(storage, 'owner');
  assert.equal(viewed.trip, key);
  assert.notEqual(viewed.trip, balanceNoticeKey('INR', 51));
  assert.notEqual(viewed.trip, balanceNoticeKey('USD', 50));
  assert.equal(viewed.other, undefined);
  assert.deepEqual(loadViewedBalances(storage, 'other'), {});
  assert.equal(balanceNoticeKey('INR', -50), null);
  assert.equal(balanceNoticeKey('INR', null), null);
  values.set('tripsplit-viewed-balances-owner', '[]');
  assert.throws(() => loadViewedBalances(storage, 'owner'), /Invalid saved balance read status/);
  assert.throws(() => saveViewedBalance({ setItem() { throw new Error('storage blocked'); } }, 'owner', {}, 'trip', key), /storage blocked/);
});
