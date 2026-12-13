import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { createServer } from 'vite';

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
