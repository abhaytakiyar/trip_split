import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { computeBalances } from './balances.js';
import { encodeExpense, decodeExpense } from './financialProof.js';
import { reassignGuestTransaction } from './guestReassignment.js';

const members = [{ id: 'guest' }, { id: 'member' }, { id: 'other' }];

test('combines both payers and equal shares without changing other balances', () => {
  const expense = { type: 'expense', amount: 120, paidBy: 'guest',
    payerAmounts: { guest: 30, member: 40, other: 50 }, splitType: 'equal',
    splits: { guest: 1, member: 1, other: 1 }, personal: false };
  const updated = reassignGuestTransaction(expense, 'guest', 'member');
  assert.equal(updated.splitType, 'shares');
  assert.deepEqual(updated.splits, { member: 2, other: 1 });
  assert.deepEqual(updated.payerAmounts, { member: 70, other: 50 });
  const before = computeBalances(members, [expense]).net;
  const after = computeBalances(members, [decodeExpense(encodeExpense(updated))]).net;
  assert.equal(after.member, before.member + before.guest);
  assert.equal(after.other, before.other);
  assert.equal(after.guest, 0);
});

test('combines exact splits and preserves historical settlements', () => {
  const expense = { type: 'expense', amount: 10, paidBy: 'other', splitType: 'exact',
    splits: { guest: 0.1, member: 0.2, other: 9.7 }, personal: false };
  assert.deepEqual(reassignGuestTransaction(expense, 'guest', 'member').splits, { member: 0.3, other: 9.7 });
  assert.deepEqual(reassignGuestTransaction({ type: 'settlement', amount: 4, paidBy: 'guest', to: 'member' }, 'guest', 'member'),
    { type: 'settlement', amount: 4, paidBy: 'member', to: 'member' });
  assert.equal(reassignGuestTransaction({ ...expense, deleted: true }, 'guest', 'member'), null);
  assert.equal(reassignGuestTransaction({ ...expense, splits: { other: 10 } }, 'guest', 'member'), null);
});

test('combines shares and personal-expense payers without mutating the original', () => {
  const expense = { type: 'expense', amount: 10, paidBy: 'guest',
    payerAmounts: { guest: 3, member: 7 }, splitType: 'shares',
    splits: { guest: 2, member: 3, other: 1 }, personal: true };
  const original = structuredClone(expense);
  const updated = reassignGuestTransaction(expense, 'guest', 'member');
  assert.deepEqual(expense, original);
  assert.equal(updated.paidBy, 'member');
  assert.equal(updated.payerAmounts, null);
  assert.deepEqual(updated.splits, { member: 5, other: 1 });
  assert.deepEqual(computeBalances(members, [updated]).net, { guest: 0, member: 0, other: 0 });
});

test('rejects invalid participant, share and contribution data', () => {
  const expense = { type: 'expense', amount: 10, paidBy: 'guest',
    payerAmounts: { guest: 4, member: 6 }, splitType: 'shares', splits: { guest: 1 }, personal: false };
  assert.throws(() => reassignGuestTransaction(expense, 'guest', 'guest'));
  assert.throws(() => reassignGuestTransaction({ ...expense, splits: { guest: -1 } }, 'guest', 'member'));
  assert.throws(() => reassignGuestTransaction({ ...expense, payerAmounts: { guest: 0.001 } }, 'guest', 'member'));
});
