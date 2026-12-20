import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { tripChangeTypes, loadActivityReadStatus, saveActivityReadStatus, unreadActivity } from './tripActivity.js';

test('reports trip and participant changes without treating defaults as edits', () => {
  const before = { name: 'Trip', members: [{ id: 'a' }, { id: 'b' }] };
  assert.deepEqual(tripChangeTypes(before, { name: 'Trip', cover: '', theme: 0, budget: 0 }), []);
  assert.deepEqual(tripChangeTypes(before, { name: 'New', members: [{ id: 'a' }, { id: 'c' }] }),
    ['trip_updated', 'member_joined', 'member_removed']);
  assert.deepEqual(tripChangeTypes(before, { members: [{ id: 'a', name: 'Edited' }, { id: 'b' }] }), []);
  assert.deepEqual(tripChangeTypes(before, { lat: 0, lng: 10, placeName: 'Place', tag: 'Food' }), ['trip_updated']);
  const places = [{ lat: 0, lng: 10, placeName: 'Place' }];
  assert.deepEqual(tripChangeTypes({ ...before, locations: places }, { locations: [...places] }), []);
  assert.deepEqual(tripChangeTypes({ ...before, locations: places }, { locations: [] }), ['trip_updated']);
});

test('read state is per account and trip, persists and reports invalid storage', () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const items = [{ id: 'event', trip: { id: 'one' } }, { id: 'event', trip: { id: 'two' } }];
  assert.deepEqual(saveActivityReadStatus(storage, 'alice', [], items), ['one:event', 'two:event']);
  assert.deepEqual(loadActivityReadStatus(storage, 'alice'), ['one:event', 'two:event']);
  assert.deepEqual(loadActivityReadStatus(storage, 'bob'), []);
  values.set('tripsplit-activity-seen-alice', '{}');
  assert.throws(() => loadActivityReadStatus(storage, 'alice'), /Invalid saved read status/);
  assert.throws(() => saveActivityReadStatus({ setItem() { throw new Error('storage blocked'); } }, 'alice', [], items), /storage blocked/);
});

test('opening one activity removes only that trip event from unread notifications', () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const items = [
    { id: 'event', trip: { id: 'one' } },
    { id: 'event', trip: { id: 'two' } },
    { id: 'other', trip: { id: 'one' } }
  ];
  saveActivityReadStatus(storage, 'alice', [], [items[0]]);
  const seen = loadActivityReadStatus(storage, 'alice');
  assert.deepEqual(unreadActivity(items, seen), [items[1], items[2]]);
  assert.deepEqual(unreadActivity(items, loadActivityReadStatus(storage, 'bob')), items);
  saveActivityReadStatus(storage, 'alice', seen, unreadActivity(items, seen));
  assert.deepEqual(unreadActivity(items, loadActivityReadStatus(storage, 'alice')), []);
});
