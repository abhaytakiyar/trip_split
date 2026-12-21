import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expenseSnapshot, sameExpense, overlayExpenseDrafts, showExpenseSyncBanner } from './offlineExpenses.js';
import { describeExpenseVersions } from './expenseReview.js';

test('describes both expense versions with names and financial details', () => {
  const trip = { currency: 'USD', members: [{ id: 'a', uid: 'user-a', name: 'Alex' }, { id: 'b', name: 'Bo' }] };
  const original = { type: 'expense', title: 'Lunch', amount: 25, paidBy: 'a', createdBy: 'user-a',
    splitType: 'exact', splits: { a: 10, b: 15 }, payerAmounts: { a: 20, b: 5 }, note: 'Cafe' };
  const [first, second] = describeExpenseVersions(original, { ...original, amount: 30, splits: { a: 12, b: 18 } }, trip).map(Object.fromEntries);
  assert.equal(first['Paid by'], 'Alex');
  assert.equal(first['Added by'], 'Alex');
  assert.equal(first.Contributions, 'Alex: $20.00, Bo: $5.00');
  assert.equal(first['Split between'], 'Alex: $10.00, Bo: $15.00');
  assert.equal(second['Split between'], 'Alex: $12.00, Bo: $18.00');
  assert.equal(second.Amount, '$30.00');
});

test('keeps unknown members distinct across versions without exposing identifiers', () => {
  const [first, second] = describeExpenseVersions(
    { paidBy: 'private-a', splitType: 'shares', splits: { 'private-a': 2, 'private-b': 1 }, amount: 8 },
    { paidBy: 'private-b', splitType: 'shares', splits: { 'private-b': 2, 'private-a': 1 }, amount: 8 }
  ).map(Object.fromEntries);
  assert.equal(first['Split between'], 'Unknown member 1: 2 shares, Unknown member 2: 1 share');
  assert.equal(second['Paid by'], 'Unknown member 2');
  assert.equal(second.Amount, '8 (currency unavailable)');
  assert.equal(describeExpenseVersions(null, null)[1], null);
});

test('shows the sync banner offline or when online sync needs attention', () => {
  assert.equal(showExpenseSyncBanner(true, [], ''), false);
  assert.equal(showExpenseSyncBanner(true, [{ status: 'pending' }], ''), true);
  assert.equal(showExpenseSyncBanner(false, [], ''), true);
  assert.equal(showExpenseSyncBanner(true, [{ status: 'failed' }], ''), true);
  assert.equal(showExpenseSyncBanner(true, [{ status: 'conflict' }], ''), true);
  assert.equal(showExpenseSyncBanner(true, [{ status: 'pending' }], 'Sync unavailable'), true);
});

test('expense comparison detects financial changes but ignores metadata and object key order', () => {
  const first = { title: 'Lunch', amount: 25, splits: { a: 10, b: 15 }, createdAt: 1 };
  assert.equal(sameExpense(first, { ...first, splits: { b: 15, a: 10 }, createdAt: 2 }), true);
  assert.equal(sameExpense(first, { ...first, amount: 26 }), false);
  assert.equal(sameExpense(first, { ...first, place: { lat: 0, lng: 0, placeName: 'Cafe' } }), false);
  assert.equal(sameExpense({ ...first, place: null }, first), true);
  assert.equal(sameExpense(first, null), false);
  assert.equal(expenseSnapshot(null), null);
});

test('overlay applies ordered drafts and stops at conflicts for each expense', () => {
  const expenses = [{ id: 'existing', title: 'Server', date: '2024-01-01' }];
  const drafts = [
    { tripId: 'trip', expenseId: 'new', action: 'create', status: 'pending', data: { title: 'New', date: '2024-02-01' } },
    { tripId: 'trip', expenseId: 'new', action: 'update', status: 'pending', data: { title: 'Edited' } },
    { tripId: 'trip', expenseId: 'existing', action: 'update', status: 'conflict', data: { title: 'Conflict' } },
    { tripId: 'trip', expenseId: 'existing', action: 'delete', status: 'pending' },
    { tripId: 'other', expenseId: 'new', action: 'delete', status: 'pending' }
  ];
  assert.deepEqual(overlayExpenseDrafts(expenses, drafts, 'trip'), [
    { id: 'new', title: 'Edited', date: '2024-02-01', pendingSync: true },
    { id: 'existing', title: 'Server', date: '2024-01-01' }
  ]);
});

test('overlay handles draft deletes and expenses without dates', () => {
  const expenses = [{ id: 'remove', date: '2024-01-01' }, { id: 'missing-date' }];
  const drafts = [{ tripId: 'trip', expenseId: 'remove', action: 'delete', status: 'pending' }];
  assert.deepEqual(overlayExpenseDrafts(expenses, drafts, 'trip'), [{ id: 'missing-date' }]);
});

test('unsynced creates stay under their expense date rather than moving to the top', () => {
  const expenses = [
    { id: 'old', date: '2024-01-01', time: '10:00' },
    { id: 'latest', date: '2024-01-03', time: '12:00' }
  ];
  const drafts = [{
    tripId: 'trip',
    expenseId: 'unsynced',
    action: 'create',
    status: 'pending',
    data: { date: '2024-01-02', time: '18:00', title: 'Unsynced lunch' }
  }];
  assert.deepEqual(overlayExpenseDrafts(expenses, drafts, 'trip'), [
    { id: 'latest', date: '2024-01-03', time: '12:00' },
    { id: 'unsynced', date: '2024-01-02', time: '18:00', title: 'Unsynced lunch', pendingSync: true },
    { id: 'old', date: '2024-01-01', time: '10:00' }
  ]);
});
