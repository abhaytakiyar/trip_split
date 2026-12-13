import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { buildSplitwiseExpense, NEW_GUEST, parseSplitwiseCSV, parseSplitwiseRows, resolveSplitwiseMembers } from './splitwiseImport.js';
import { computeBalances } from './balances.js';
import { splitwiseDateUpdates } from './tripDates.js';

const csv = `Date,Description,Category,Cost,Currency,Alice,Bob,Charlie
2026-01-02,"Dinner, shared",Food,100.00,INR,40.00,-10.00,-30.00
2026-01-03,Payment,Payment,10.00,INR,-10.00,10.00,0
Total balance,,,,,40,-10,-30`;

test('parses Splitwise CSV, reporting skipped payments and ignoring the summary', () => {
  const parsed = parseSplitwiseCSV(csv, 'INR');
  assert.deepEqual(parsed.members, ['Alice', 'Bob', 'Charlie']);
  assert.equal(parsed.paymentsSkipped, 1);
  assert.deepEqual(parsed.dateRange, { startDate: '2026-01-02', endDate: '2026-01-03' });
  assert.equal(parsed.expenses.length, 1);
  assert.equal(parsed.expenses[0].title, 'Dinner, shared');
  assert.deepEqual(parsed.expenses[0].net, [4000, -1000, -3000]);
  assert.equal(parsed.expenses[0].error, '');
});

test('requires explicit original contributions and shares that match exported balances', () => {
  const { members, expenses: [row] } = parseSplitwiseCSV(csv, 'INR');
  const mapping = ['a', 'b', 'c'];
  const entries = [{ paid: '80', owed: '40' }, { paid: '20', owed: '30' }, { paid: '0', owed: '30' }];
  const expense = buildSplitwiseExpense(row, members, mapping, entries, 'food', 'uid');
  assert.deepEqual(expense.payerAmounts, { a: 80, b: 20 });
  assert.deepEqual(expense.splits, { a: 40, b: 30, c: 30 });
  assert.deepEqual(computeBalances(mapping.map((id) => ({ id })), [expense]).net, { a: 40, b: -10, c: -30 });
  assert.throws(() => buildSplitwiseExpense(row, members, mapping, [], 'food', 'uid'), /Enter a non-negative/);
  assert.throws(() => buildSplitwiseExpense(row, members, ['a', 'a', 'c'], entries, 'food', 'uid'), /different trip member/);
  assert.throws(() => buildSplitwiseExpense(row, members, mapping, [{ paid: '81', owed: '40' }, ...entries.slice(1)], 'food', 'uid'), /balance change/);
  assert.throws(() => buildSplitwiseExpense(row, members, mapping, [{ paid: '81', owed: '41' }, ...entries.slice(1)], 'food', 'uid'), /expense total/);
});

test('blocks unrecognized formats, ambiguous dates, refunds, mismatched currency and invalid net totals', () => {
  assert.throws(() => parseSplitwiseCSV('Date,Amount\n2026-01-01,10', 'INR'), /Expected Splitwise columns/);
  assert.throws(() => parseSplitwiseCSV('Date,Description,Category,Cost,Currency,Alice,alice', 'INR'), /unique/);
  const header = ['Date', 'Description', 'Category', 'Cost', 'Currency', 'Alice', 'Bob'];
  const result = parseSplitwiseRows([
    header,
    ['01/02/2026', 'Ambiguous date', 'Food', 10, 'INR', 5, -5],
    [new Date('2026-01-02T00:00:00Z'), 'Refund', 'Food', -10, 'INR', 5, -5],
    ['2026-02-30', 'Invalid date', 'Food', 10, 'INR', 5, -5],
    ['2026-01-02', 'Foreign', 'Food', 10, 'USD', 5, -5],
    ['2026-01-02', 'Unbalanced', 'Food', 10, 'INR', 5, -4]
  ], 'INR');
  assert.ok(result.expenses.every((row) => row.error));
  assert.match(result.expenses[1].error, /refunds/);
  assert.match(result.expenses[3].error, /Currency/);
  assert.match(result.expenses[4].error, /zero/);
});

test('matches duplicate keys across reordered member columns and spreadsheet values', () => {
  const first = parseSplitwiseCSV(csv, 'INR').expenses[0];
  const second = parseSplitwiseRows([
    ['Date', 'Description', 'Category', 'Cost', 'Currency', 'Charlie', 'Bob', 'Alice'],
    [new Date('2026-01-02T00:00:00Z'), 'Dinner, shared', 'Food', 100, 'INR', -30, -10, 40]
  ], 'INR').expenses[0];
  assert.equal(first.sourceKey, second.sourceKey);
});

test('resolves new guests without changing the trip or merging people', () => {
  const trip = { ownerId: 'owner', memberUids: ['owner'], members: [{ id: 'existing', uid: 'owner', name: 'Owner' }] };
  const nextId = ['existing', 'guest-1', 'guest-2'][Symbol.iterator]();
  const result = resolveSplitwiseMembers(['Owner', 'Alex', 'Sam'], ['existing', NEW_GUEST, NEW_GUEST], trip, 'owner', () => nextId.next().value);
  assert.deepEqual(result.mapping, ['existing', 'guest-1', 'guest-2']);
  assert.deepEqual(result.guests, [
    { id: 'guest-1', name: 'Alex', uid: null, photo: null, upi: '' },
    { id: 'guest-2', name: 'Sam', uid: null, photo: null, upi: '' }
  ]);
  assert.equal(trip.members.length, 1);
  assert.throws(() => resolveSplitwiseMembers(['A', 'B'], ['existing', 'existing'], trip, 'owner', () => 'new'), /different trip member/);
  assert.throws(() => resolveSplitwiseMembers(['Alex'], [NEW_GUEST], { ...trip, memberUids: ['owner', 'member'] }, 'member', () => 'new'), /owners and admins/);
  assert.throws(() => resolveSplitwiseMembers(['x'.repeat(41)], [NEW_GUEST], trip, 'owner', () => 'new'), /40 characters/);
});

test('finds the complete exported date range including payments and rejects ambiguous dates', () => {
  const header = ['Date', 'Description', 'Category', 'Cost', 'Currency', 'Alice', 'Bob'];
  const rows = [
    header,
    ['2024-09-15', 'Dinner', 'Food', 10, 'INR', 5, -5],
    [new Date('2024-09-20T00:00:00Z'), 'Payment', 'Payment', 5, 'INR', -5, 5],
    ['2024-09-01', 'Payment', 'Payment', 5, 'INR', -5, 5],
    ['Total balance', '', '', '', '', 0, 0]
  ];
  assert.deepEqual(parseSplitwiseRows(rows, 'INR').dateRange, { startDate: '2024-09-01', endDate: '2024-09-20' });
  assert.deepEqual(parseSplitwiseRows([header, rows[2]], 'INR').dateRange, { startDate: '2024-09-20', endDate: '2024-09-20' });
  assert.equal(parseSplitwiseRows([...rows, ['01/02/2024', 'Payment', 'Payment', 5, 'INR', -5, 5]], 'INR').dateRange, null);
  assert.equal(parseSplitwiseRows([header, ['2024-02-30', 'Dinner', 'Food', 10, 'INR', 5, -5]], 'INR').dateRange, null);
});

test('sets exact export dates and requires an owner or admin when they change', () => {
  const trip = { startDate: '2024-09-10', endDate: '2024-09-20', ownerId: 'owner', adminUids: ['admin'], memberUids: ['owner', 'admin', 'member'] };
  assert.deepEqual(splitwiseDateUpdates(trip, { startDate: '2024-09-10', endDate: '2024-09-20' }, 'member'), {});
  assert.throws(() => splitwiseDateUpdates(trip, { startDate: '2024-09-10', endDate: '2024-09-19' }, 'member'), /Only trip owners and admins/);
  assert.deepEqual(splitwiseDateUpdates(trip, { startDate: '2024-09-12', endDate: '2024-09-19' }, 'admin'), { startDate: '2024-09-12', endDate: '2024-09-19' });
  assert.deepEqual(splitwiseDateUpdates(trip, { startDate: '2024-09-01', endDate: '2024-09-30' }, 'owner'), { startDate: '2024-09-01', endDate: '2024-09-30' });
  assert.throws(() => splitwiseDateUpdates(trip, null, 'owner'), /valid date/);
  assert.throws(() => splitwiseDateUpdates(trip, { startDate: '2024-09-21', endDate: '2024-09-20' }, 'owner'), /valid date/);
  assert.throws(() => splitwiseDateUpdates(trip, { startDate: '2024-09-10', endDate: '2024-09-20' }, 'removed'), /no longer an active trip member/);
});
