import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { demoLocations, hasLocation, placeSearchResults, searchTrips, tripFeatures, validateLocation } from './geo.js';
import { dismissMapHint, mapStateKey, readMapHint, readMapState, saveMapState } from './persist.js';

test('only valid coordinates become map features and demo samples do not overwrite saved locations', () => {
  const trips = [{ id: 'zero', name: 'Zero trip', lat: 0, lng: 0 }, { id: 'bad', lat: 91, lng: 0 }, { id: 'missing' }];
  assert.equal(hasLocation(trips[0]), true);
  assert.deepEqual(tripFeatures(trips).features.map((feature) => feature.id), ['zero']);
  assert.equal(tripFeatures(trips).features[0].properties.name, 'Zero trip');
  const samples = demoLocations([{ id: 'goa-demo' }, { id: 'feature-test-demo', lat: null }], true);
  assert.equal(hasLocation(samples[0]), true);
  assert.equal(hasLocation(samples[1]), false);
  assert.equal(hasLocation(demoLocations([{ id: 'goa-demo' }], false)[0]), false);
});

test('rejects invalid coordinates, names and tags while allowing cleared locations', () => {
  validateLocation({ lat: null, lng: null, placeName: '', tag: '' });
  validateLocation({ lat: -90, lng: 180, placeName: 'A', tag: 'Food' });
  assert.throws(() => validateLocation({ lat: 90.01 }), /lat/);
  assert.throws(() => validateLocation({ lng: '10' }), /lng/);
  assert.throws(() => validateLocation({ placeName: 'x'.repeat(101) }), /place name/);
  assert.throws(() => validateLocation({ tag: 'Unknown' }), /tag/);
});

test('searches trip names and places without requiring a location', () => {
  const trips = [{ id: 'a', name: 'Beach Trip', placeName: 'Goa, India' }, { id: 'b', name: 'Mountain trip' }, { id: 'c' }];
  assert.deepEqual(searchTrips(trips, ' GOA ').map((trip) => trip.id), ['a']);
  assert.deepEqual(searchTrips(trips, 'TRIP').map((trip) => trip.id), ['a', 'b']);
  assert.deepEqual(searchTrips(trips, 'missing'), []);
  assert.deepEqual(searchTrips(trips, ' '), []);
});

test('reads place suggestions with valid names and coordinates', () => {
  const feature = (formatted, coordinates) => ({ properties: { formatted }, geometry: { coordinates } });
  const results = placeSearchResults({ features: [
    feature('Goa, India', [73.8, 15.4]),
    feature('Invalid', [200, 15]),
    { properties: { name: 'Panaji', city: 'Panaji', state: 'Goa', country: 'India' }, geometry: { coordinates: [73.82, 15.49] } },
    feature('', [0, 0])
  ] });
  assert.deepEqual(results, [
    { name: 'Goa, India', lat: 15.4, lng: 73.8 },
    { name: 'Panaji, Goa, India', lat: 15.49, lng: 73.82 }
  ]);
  assert.deepEqual(placeSearchResults({ features: [] }), []);
  assert.throws(() => placeSearchResults({}), /Invalid place search response/);
});

test('map preferences are per account, validated and tolerate storage failures', () => {
  const entries = new Map();
  const storage = () => ({ getItem: (key) => entries.get(key), setItem: (key, value) => entries.set(key, value) });
  const key = mapStateKey('user', false);
  saveMapState(storage, key, { scope: 'owned', tag: 'Food', style: 'Terrain', center: [10, 20], zoom: 8 });
  assert.deepEqual(readMapState(storage, key), { scope: 'owned', tag: 'Food', style: 'Terrain', center: [10, 20], zoom: 8 });
  assert.notEqual(key, mapStateKey('user', true));
  entries.set(key, JSON.stringify({ scope: 'public', tag: 'Invalid', style: 'Invalid', center: [999, 0], zoom: 200 }));
  assert.deepEqual(readMapState(storage, key), { scope: 'all', tag: 'All', style: 'Standard', center: null, zoom: 2 });
  assert.doesNotThrow(() => readMapState(() => { throw new Error('unavailable'); }, key));
});

test('remembers when a map hint is dismissed separately for each account', () => {
  const entries = new Map();
  const storage = () => ({ getItem: (key) => entries.get(key), setItem: (key, value) => entries.set(key, value) });
  const key = mapStateKey('user', false);
  assert.equal(readMapHint(storage, key), true);
  dismissMapHint(storage, key);
  assert.equal(readMapHint(storage, key), false);
  assert.equal(readMapHint(storage, mapStateKey('user', true)), true);
});
