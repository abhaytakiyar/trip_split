import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { demoLocations, hasLocation, mapPreviewPadding, placeExpenseSummary, placeSearchResults, searchTrips, tripFeatures, tripLocations, tripPlaceEntries, validateLocation } from './geo.js';
import { dismissMapHint, mapStateKey, readMapHint, readMapState, saveMapState } from './persist.js';

test('keeps the selected map center between the filters and trip preview', () => {
  const padding = mapPreviewPadding(800, 180, 550);
  const centerY = (800 + padding.top - padding.bottom) / 2;
  assert.ok(centerY > 180 && centerY < 550);
  assert.deepEqual(mapPreviewPadding(300, 180, 160), { top: 192, bottom: 107, left: 0, right: 0 });
});

test('only valid coordinates become map features and demo samples do not overwrite saved locations', () => {
  const trips = [{ id: 'zero', name: 'Zero trip', lat: 0, lng: 0 }, { id: 'bad', lat: 91, lng: 0 }, { id: 'missing' }];
  assert.equal(hasLocation(trips[0]), true);
  assert.equal(tripFeatures(trips).features.length, 1);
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
  assert.deepEqual(searchTrips(trips, ' GOA ').map(({ trip }) => trip.id), ['a']);
  assert.deepEqual(searchTrips(trips, 'TRIP').map(({ trip }) => trip.id), ['a', 'b']);
  assert.deepEqual(searchTrips(trips, 'missing'), []);
  assert.deepEqual(searchTrips(trips, ' '), []);
});

test('maps, searches and selects each place independently while preserving legacy and cleared locations', () => {
  const places = [
    { lat: 15, lng: 73, placeName: 'Goa' },
    { lat: 19, lng: 72, placeName: 'Mumbai' }
  ];
  const trip = { id: 'trip', name: 'Holiday', lat: 15, lng: 73, placeName: 'Goa', locations: places };
  const legacy = { id: 'old', lat: 0, lng: 0, placeName: 'Old place' };
  const features = tripFeatures([trip, legacy]).features;
  assert.deepEqual(features.map((feature) => feature.geometry.coordinates), [[73, 15], [72, 19], [0, 0]]);
  assert.equal(new Set(features.map((feature) => feature.id)).size, 3);
  const result = searchTrips([trip], 'mumbai');
  assert.equal(result.length, 1);
  assert.equal(result[0].place.placeName, 'Mumbai');
  assert.equal(result[0].id, features[1].id);
  assert.equal(tripPlaceEntries([{ ...trip, locations: [places[1]] }])[0].id, result[0].id);
  assert.equal(tripLocations(legacy)[0].placeName, 'Old place');
  assert.equal(hasLocation({ ...trip, locations: [] }), false);
  assert.equal(hasLocation(demoLocations([{ id: 'goa-demo', locations: [] }], true)[0]), false);
  assert.deepEqual(searchTrips([{ ...trip, locations: [] }], 'goa'), []);
  const stored = { ...trip, locations: [{ point: { latitude: 19, longitude: 72 }, placeName: 'Mumbai' }] };
  assert.deepEqual(tripLocations(stored), [places[1]]);
  assert.deepEqual(tripFeatures([stored]).features[0].geometry.coordinates, [72, 19]);
});

test('validates multiple places and the 20-place limit', () => {
  const places = Array.from({ length: 20 }, (_, i) => ({ lat: i, lng: i, placeName: `Place ${i}` }));
  validateLocation({ locations: places });
  validateLocation({ locations: [] });
  assert.throws(() => validateLocation({ locations: [...places, places[0]] }), /20 places/);
  assert.throws(() => validateLocation({ locations: [places[0], places[0]] }), /already been added/);
  assert.throws(() => validateLocation({ locations: [{ ...places[0], lat: 91 }] }), /Invalid saved place/);
  assert.throws(() => validateLocation({ locations: [{ ...places[0], extra: true }] }), /Invalid saved place/);
  assert.throws(() => validateLocation({ locations: null }), /20 places/);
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

test('summarizes only expenses linked to the exact place, including personal and draft entries', () => {
  const place = { lat: 0, lng: 1, placeName: 'Beach' };
  const entries = [
    { type: 'expense', amount: 0.1, place },
    { type: 'expense', amount: 0.2, place: { ...place }, personal: true, pendingSync: true },
    { type: 'expense', amount: 5, place: { ...place, placeName: 'Old name' } },
    { type: 'settlement', amount: 10, place },
    { type: 'expense', amount: 20 }
  ];
  assert.deepEqual(placeExpenseSummary(entries, place), { count: 2, total: 0.3 });
  assert.deepEqual(placeExpenseSummary(entries, { ...place, lng: 2 }), { count: 0, total: 0 });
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
