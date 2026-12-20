import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { createServer } from 'vite';
import { expenseSettlementProgress } from './balances.js';

test('demo operations persist activity and notify subscribers', async () => {
  const savedStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const db = await server.ssrLoadModule('/src/lib/demoDb.js');
    let activities = [];
    const stop = db.watchTripActivity('goa-demo', (items) => { activities = items; });
    await db.addExpense('goa-demo', { title: 'Test' });
    const state = JSON.parse(values.get('tripsplit-demo-v1'));
    const expense = Object.values(state.expenses['goa-demo']).find((item) => item.title === 'Test');
    await db.updateExpense('goa-demo', expense.id, { title: 'Updated' });
    await db.deleteExpense('goa-demo', expense.id);
    await db.updateTrip('goa-demo', { name: 'Updated trip' });
    assert.deepEqual(new Set(activities.map((item) => item.type)),
      new Set(['expense_added', 'expense_updated', 'expense_deleted', 'trip_updated']));
    assert.equal(Object.keys(JSON.parse(values.get('tripsplit-demo-v1')).activity['goa-demo']).length, 4);
    stop();
  } finally {
    await server.close();
    globalThis.localStorage = savedStorage;
  }
});

test('only the payer can withdraw a pending request and its expense becomes available again', async () => {
  const savedStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const db = await server.ssrLoadModule('/src/lib/demoDb.js');
    let state = JSON.parse(values.get('tripsplit-demo-v1'));
    const trip = state.trips['goa-demo'];
    const expense = Object.values(state.expenses[trip.id]).find((item) => item.title === 'Fish thali lunch');
    const user = { uid: db.DEMO_UID };
    const debt = { from: 'm-me', to: 'm-priya', amount: 100, idempotencyKey: 'withdraw-test' };
    await db.recordExpenseSettlement(trip, expense, user, debt);
    state = JSON.parse(values.get('tripsplit-demo-v1'));
    const before = expenseSettlementProgress(trip.members, expense, Object.values(state.payments[trip.id]));
    assert.equal(before.availableDebts.find((item) => item.from === debt.from && item.to === debt.to).amount, 230);
    await assert.rejects(db.withdrawPayment(trip.id, debt.idempotencyKey, 'u-priya'), /active payer/);
    await db.withdrawPayment(trip.id, debt.idempotencyKey, user.uid);
    state = JSON.parse(values.get('tripsplit-demo-v1'));
    assert.equal(state.payments[trip.id][debt.idempotencyKey].status, 'withdrawn');
    assert.equal(state.payments[trip.id][debt.idempotencyKey].withdrawnBy, user.uid);
    const after = expenseSettlementProgress(trip.members, expense, Object.values(state.payments[trip.id]));
    assert.equal(after.availableDebts.find((item) => item.from === debt.from && item.to === debt.to).amount, 330);
    await assert.rejects(db.withdrawPayment(trip.id, debt.idempotencyKey, user.uid), /pending/);
    await assert.rejects(db.reviewPayment(trip.id, debt.idempotencyKey, 'u-priya', true), /pending/);
    await db.recordPayment(trip, user, { from: 'm-me', to: 'm-priya', amount: 25 });
    state = JSON.parse(values.get('tripsplit-demo-v1'));
    const generalPayment = Object.values(state.payments[trip.id]).find((payment) => !payment.kind);
    await db.withdrawPayment(trip.id, generalPayment.id, user.uid);
    state = JSON.parse(values.get('tripsplit-demo-v1'));
    assert.equal(state.payments[trip.id][generalPayment.id].status, 'withdrawn');
  } finally {
    await server.close();
    globalThis.localStorage = savedStorage;
  }
});
