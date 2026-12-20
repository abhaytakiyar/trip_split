import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { tripRole, canManageTrip, canEditTrip, canDeleteTrip, canEditExpense, canDeleteExpense, checkMemberLimit, tripIsReadOnly } from './permissions.js';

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

test('active members can edit trips but only owners can delete them', () => {
  assert.equal(canEditTrip({ uid: 'owner' }, trip), true);
  assert.equal(canEditTrip({ uid: 'admin' }, trip), true);
  assert.equal(canEditTrip({ uid: 'member' }, trip), true);
  assert.equal(canEditTrip({ uid: 'other' }, trip), false);
  assert.equal(canDeleteTrip({ uid: 'owner' }, trip), true);
  assert.equal(canDeleteTrip({ uid: 'admin' }, trip), false);
  assert.equal(canDeleteTrip({ uid: 'member' }, trip), false);
});

test('active members may edit expenses, but may delete only their own', () => {
  const expense = { createdBy: 'member' };
  assert.equal(canManageTrip('owner'), true);
  assert.equal(canManageTrip('admin'), true);
  assert.equal(canManageTrip('member'), false);
  assert.equal(canEditExpense('owner'), true);
  assert.equal(canEditExpense('admin'), true);
  assert.equal(canEditExpense('member'), true);
  assert.equal(canEditExpense(null), false);
  assert.equal(canDeleteExpense('owner', expense, 'owner'), true);
  assert.equal(canDeleteExpense('admin', expense, 'admin'), true);
  assert.equal(canDeleteExpense('member', expense, 'member'), true);
  assert.equal(canDeleteExpense('member', expense, 'other'), false);
  assert.equal(canDeleteExpense('member', {}, 'member'), false);
  assert.equal(canDeleteExpense('member', {}, undefined), false);
  assert.equal(canDeleteExpense(null, expense, 'member'), false);
});
