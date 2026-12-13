import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { tripRole, canManageTrip, canEditExpense, checkMemberLimit, tripIsReadOnly } from './permissions.js';

test('allows ten participants and treats larger trips as read-only', () => {
  assert.doesNotThrow(() => checkMemberLimit(10));
  assert.throws(() => checkMemberLimit(11), /at most 10/);
  assert.equal(tripIsReadOnly({ members: Array(10).fill({}) }), false);
  assert.equal(tripIsReadOnly({ members: Array(11).fill({}) }), true);
  assert.equal(tripIsReadOnly({ members: [], memberUids: Array(11).fill('uid') }), true);
});

const trip = { ownerId: 'owner', adminUids: ['admin'], memberUids: ['owner', 'admin', 'member'] };

test('roles are scoped to active members and explicit ownership', () => {
  assert.equal(tripRole(trip, 'owner'), 'owner');
  assert.equal(tripRole(trip, 'admin'), 'admin');
  assert.equal(tripRole(trip, 'member'), 'member');
  assert.equal(tripRole(trip, 'other'), null);
  assert.equal(tripRole({ ...trip, memberUids: ['owner'] }, 'admin'), null);
  assert.equal(tripRole({ ...trip, ownerId: undefined }, 'owner'), null);
  assert.equal(tripRole({ ...trip, deleted: true }, 'owner'), null);
});

test('members may edit only their own expenses', () => {
  const expense = { createdBy: 'member' };
  assert.equal(canManageTrip('owner'), true);
  assert.equal(canManageTrip('admin'), true);
  assert.equal(canManageTrip('member'), false);
  assert.equal(canEditExpense('owner', expense, 'owner'), true);
  assert.equal(canEditExpense('admin', expense, 'admin'), true);
  assert.equal(canEditExpense('member', expense, 'member'), true);
  assert.equal(canEditExpense('member', expense, 'other'), false);
  assert.equal(canEditExpense('member', {}, 'member'), false);
  assert.equal(canEditExpense(null, expense, 'member'), false);
});
