import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { confirmedSettlements, exactSplitsMatch, validatePayerAmounts, paymentsOf } from './payments.js';
import { computeBalances, expenseSettlementProgress, shareOf, trackedExpenseTotal, filterAndSortSplurges, unavailableSettlementRecipients } from './balances.js';

const members = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

test('only recipient-confirmed payments change balances', () => {
  const payments = [
    { id: 'one', paidBy: 'a', to: 'b', amount: 10, status: 'pending' },
    { id: 'two', paidBy: 'a', to: 'b', amount: 7, status: 'rejected' },
    { id: 'three', paidBy: 'a', to: 'b', amount: 5, status: 'confirmed' }
  ];
  assert.deepEqual(computeBalances(members, confirmedSettlements(payments)).net, { a: 5, b: -5, c: 0 });
});

test('validates multiple payer amounts exactly in cents', () => {
  assert.deepEqual(validatePayerAmounts('1.00', { a: '0.60', b: '0.40', c: '' }), { a: 0.6, b: 0.4 });
  assert.throws(() => validatePayerAmounts('1.00', { a: '0.6', b: '0.39' }), /add up/);
  assert.throws(() => validatePayerAmounts('1.00', { a: '1', b: '' }), /at least two/);
  assert.throws(() => validatePayerAmounts('1.00', { a: '0.6', b: '-0.4' }), /valid payer/);
  assert.throws(() => validatePayerAmounts('1.00', { a: '0.601', b: '0.399' }), /valid payer/);
  assert.throws(() => validatePayerAmounts('0.001', { a: '0.01', b: '0.01' }), /valid expense/);
});

test('requires exact splits to add up to the expense, including one-cent differences', () => {
  assert.equal(exactSplitsMatch('1.00', { a: '0.60', b: '0.40' }), true);
  assert.equal(exactSplitsMatch('1.00', { a: '0.60', b: '0.39' }), false);
  assert.equal(exactSplitsMatch('1.00', { a: '0.60', b: '0.41' }), false);
  assert.equal(exactSplitsMatch('0.30', { a: '0.10', b: '0.20' }), true);
  assert.equal(exactSplitsMatch('1.00', { a: '0.999', b: '0.001' }), false);
});

test('balances every contribution while preserving legacy single-payer expenses', () => {
  const multi = { type: 'expense', amount: 1000, paidBy: 'a', payerAmounts: { a: 600, b: 400 }, splitType: 'equal', splits: { a: 1, b: 1 } };
  const legacy = { type: 'expense', amount: 90, paidBy: 'c', splitType: 'equal', splits: { a: 1, b: 1, c: 1 } };
  assert.deepEqual(paymentsOf(legacy), { c: 90 });
  assert.deepEqual(shareOf(multi), { a: 500, b: 500 });
  assert.deepEqual(computeBalances(members, [multi, legacy]), {
    net: { a: 70, b: -130, c: 60 },
    paid: { a: 600, b: 400, c: 90 },
    consumed: { a: 530, b: 530, c: 30 }
  });
});

test('personal expenses remain personal to each payer', () => {
  const expense = { type: 'expense', amount: 100, paidBy: 'a', payerAmounts: { a: 40, b: 60 }, personal: true, splits: {} };
  assert.deepEqual(shareOf(expense), { a: 40, b: 60 });
  assert.deepEqual(computeBalances(members, [expense]).net, { a: 0, b: 0, c: 0 });
});

test('tracked group spend includes personal and shared expenses', () => {
  const expenses = [
    { type: 'expense', amount: 80, personal: false },
    { type: 'expense', amount: 20, personal: true },
    { type: 'settlement', amount: 500 }
  ];
  assert.equal(trackedExpenseTotal(expenses), 100);
});

test('splurge filters and sorts by category, payer, amount and date', () => {
  const expenses = [
    { id: 'a', type: 'expense', category: 'food', paidBy: 'a', date: '2024-01-01', amount: 50 },
    { id: 'b', type: 'expense', category: 'travel', payerAmounts: { b: 30, a: 20 }, date: '2024-01-03', amount: 100 },
    { id: 'c', type: 'expense', category: 'food', paidBy: 'b', date: '2024-01-02', amount: 80 },
    { id: 'd', type: 'settlement', amount: 999 }
  ];
  assert.deepEqual(filterAndSortSplurges(expenses).map((item) => item.id), ['b', 'c', 'a']);
  assert.deepEqual(filterAndSortSplurges(expenses, { category: 'food' }).map((item) => item.id), ['c', 'a']);
  assert.deepEqual(filterAndSortSplurges(expenses, { payer: 'b', sort: 'date-asc' }).map((item) => item.id), ['c', 'b']);
  assert.deepEqual(filterAndSortSplurges(expenses, { sort: 'amount-asc' }).map((item) => item.id), ['a', 'c', 'b']);
  assert.deepEqual(filterAndSortSplurges(expenses, { range: 'all' }).map((item) => item.id), ['b', 'c', 'a']);
  assert.deepEqual(filterAndSortSplurges(expenses, { range: 'under-500' }).map((item) => item.id), ['b', 'c', 'a']);
  assert.deepEqual(filterAndSortSplurges(expenses, { range: '5000-plus' }).map((item) => item.id), []);
});

test('multiple contributions work with exact and weighted splits', () => {
  const expense = { type: 'expense', amount: 100, paidBy: 'a', payerAmounts: { a: 20, b: 80 } };
  const exact = { ...expense, splitType: 'exact', splits: { a: 60, b: 40 } };
  const shares = { ...expense, splitType: 'shares', splits: { a: 3, b: 2 } };
  assert.deepEqual(computeBalances(members, [exact]).net, { a: -40, b: 40, c: 0 });
  assert.deepEqual(computeBalances(members, [shares]).net, { a: -40, b: 40, c: 0 });
});

test('expense settlement progress follows actual shares and excludes pending requests from paid totals', () => {
  const tripMembers = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const expense = { id: 'hotel', type: 'expense', amount: 120, paidBy: 'a', splitType: 'equal', splits: { a: 1, b: 1, c: 1 } };
  const payments = [
    { id: 'confirmed', kind: 'expense_settlement', expenseId: 'hotel', paidBy: 'b', to: 'a', amountCents: 1000, status: 'confirmed' },
    { id: 'pending', kind: 'expense_settlement', expenseId: 'hotel', paidBy: 'c', to: 'a', amountCents: 500, status: 'pending' },
    { id: 'other-expense', kind: 'expense_settlement', expenseId: 'other', paidBy: 'c', to: 'a', amountCents: 9999, status: 'confirmed' }
  ];

  assert.deepEqual(expenseSettlementProgress(tripMembers, expense, payments), {
    originalCents: 8000,
    settledCents: 1000,
    remainingCents: 7000,
    pendingCents: 500,
    remainingDebts: [{ from: 'c', to: 'a', amount: 40 }, { from: 'b', to: 'a', amount: 30 }],
    availableDebts: [{ from: 'c', to: 'a', amount: 35 }, { from: 'b', to: 'a', amount: 30 }],
    status: 'partial'
  });
});

test('expense settlement progress marks fully paid and non-shared expenses correctly', () => {
  const tripMembers = [{ id: 'a' }, { id: 'b' }];
  const expense = { id: 'meal', type: 'expense', amount: 80, paidBy: 'a', splitType: 'equal', splits: { a: 1, b: 1 } };
  const full = [{ id: 'p', kind: 'expense_settlement', expenseId: 'meal', paidBy: 'b', to: 'a', amountCents: 4000, status: 'confirmed' }];

  const progress = expenseSettlementProgress(tripMembers, expense, full);
  assert.equal(progress.status, 'settled');
  assert.deepEqual(progress.remainingDebts, []);
  assert.deepEqual(expenseSettlementProgress(tripMembers, { ...expense, personal: true }, full), {
    originalCents: 0, settledCents: 0, remainingCents: 0, pendingCents: 0, remainingDebts: [], availableDebts: [], status: 'not_applicable'
  });
});

test('shows each unavailable recipient once across the visible unsettled expenses', () => {
  const tripMembers = [
    { id: 'me', uid: 'user-me' }, { id: 'guest' }, { id: 'other-guest' },
    { id: 'active', uid: 'user-active' }, { id: 'left', uid: 'user-left' }, { id: 'not-mine' }
  ];
  const byId = Object.fromEntries(tripMembers.map((member) => [member.id, member]));
  const expense = (id, paidBy) => ({ id, type: 'expense', amount: 20, paidBy, splitType: 'equal', splits: { me: 1, [paidBy]: 1 } });
  const expenses = [
    expense('one', 'guest'), expense('two', 'guest'), expense('three', 'other-guest'),
    expense('four', 'active'), expense('five', 'left'),
    { id: 'six', type: 'expense', amount: 20, paidBy: 'not-mine', splitType: 'equal', splits: { active: 1, 'not-mine': 1 } }
  ];
  const progress = expenses.map((item) => expenseSettlementProgress(tripMembers, item));
  assert.deepEqual(unavailableSettlementRecipients(progress, byId, ['user-me', 'user-active'], 'me').map((member) => member.id), ['guest', 'other-guest', 'left']);
  assert.deepEqual(unavailableSettlementRecipients(progress.slice(3, 4), byId, ['user-me', 'user-active'], 'me'), []);
  assert.deepEqual(unavailableSettlementRecipients(progress, byId, ['user-me', 'user-active'], null), []);
  byId.guest = { ...byId.guest, uid: 'user-guest' };
  assert.deepEqual(unavailableSettlementRecipients(progress, byId, ['user-me', 'user-active', 'user-guest'], 'me').map((member) => member.id), ['other-guest', 'left']);
});

test('does not warn for an expense covered by a pending or confirmed settlement', () => {
  const tripMembers = [{ id: 'me', uid: 'user-me' }, { id: 'guest' }];
  const byId = Object.fromEntries(tripMembers.map((member) => [member.id, member]));
  const expense = { id: 'meal', type: 'expense', amount: 20, paidBy: 'guest', splitType: 'equal', splits: { me: 1, guest: 1 } };
  for (const status of ['pending', 'confirmed']) {
    const payments = [{ id: 'p', kind: 'expense_settlement', expenseId: 'meal', paidBy: 'me', to: 'guest', amountCents: 1000, status }];
    const progress = expenseSettlementProgress(tripMembers, expense, payments);
    assert.deepEqual(unavailableSettlementRecipients([progress], byId, ['user-me'], 'me'), []);
  }
});
