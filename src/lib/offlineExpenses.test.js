import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expenseSnapshot, sameExpense, overlayExpenseDrafts, showExpenseSyncBanner } from './offlineExpenses.js';

test('shows the sync banner offline or when online sync needs attention', () => {
  assert.equal(showExpenseSyncBanner(true, [], ''), false);
  assert.equal(showExpenseSyncBanner(true, [{ status: 'pending' }], ''), false);
  assert.equal(showExpenseSyncBanner(false, [], ''), true);
  assert.equal(showExpenseSyncBanner(true, [{ status: 'failed' }], ''), true);
  assert.equal(showExpenseSyncBanner(true, [{ status: 'conflict' }], ''), true);
  assert.equal(showExpenseSyncBanner(true, [{ status: 'pending' }], 'Sync unavailable'), true);
});

test('expense comparison detects financial changes but ignores metadata and object key order', () => {
  const first = { title: 'Lunch', amount: 25, splits: { a: 10, b: 15 }, createdAt: 1 };
  assert.equal(sameExpense(first, { ...first, splits: { b: 15, a: 10 }, createdAt: 2 }), true);
  assert.equal(sameExpense(first, { ...first, amount: 26 }), false);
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
