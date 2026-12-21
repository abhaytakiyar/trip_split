import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { directionsUrl, nearbyPlaces, routeBetweenStops } from './geoapify.js';
import { validateItineraryDay } from './itinerary.js';

const first = { lat: 15, lng: 73, placeName: 'One' };
const second = { lat: 16, lng: 74, placeName: 'Two' };

test('validates itinerary dates, stop snapshots and limits', () => {
  validateItineraryDay('2026-12-13', [first, second]);
  assert.throws(() => validateItineraryDay('2026-02-30', [first]), /date/);
  assert.throws(() => validateItineraryDay('2026-12-13', Array(21).fill(first)), /20 stops/);
  assert.throws(() => validateItineraryDay('2026-12-13', [{ ...first, lat: 91 }]), /Invalid saved place/);
});

test('directions use the destination coordinates and reject invalid destinations', () => {
  const url = new URL(directionsUrl(first));
  assert.equal(url.searchParams.get('destination'), '15,73');
  assert.throws(() => directionsUrl({ lat: 91, lng: 0 }), /Invalid destination/);
});

test('nearby search sends a bounded geographic query and rejects invalid responses', async (t) => {
  const mocked = t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({
    features: [
      { geometry: { coordinates: [73.1, 15.1] }, properties: { name: 'Cafe', formatted: 'Cafe address' } },
      { geometry: { coordinates: [200, 15] }, properties: { name: 'Bad' } }
    ]
  }) }));
  assert.deepEqual(await nearbyPlaces(first, 'catering', 'key'), [{ name: 'Cafe', address: 'Cafe address', lat: 15.1, lng: 73.1 }]);
  const url = mocked.mock.calls[0].arguments[0];
  assert.equal(url.searchParams.get('filter'), 'circle:73,15,3000');
  assert.equal(url.searchParams.get('bias'), 'proximity:73,15');
  await assert.rejects(nearbyPlaces(first, 'invalid', 'key'), /category/);
  mocked.mock.mockImplementation(async () => ({ ok: false, status: 429 }));
  await assert.rejects(nearbyPlaces(first, 'catering', 'key'), /quota/);
});

test('routing preserves stop order and accepts valid GeoJSON only', async (t) => {
  const mocked = t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({
    features: [{ geometry: { type: 'MultiLineString', coordinates: [[[73, 15], [74, 16]]] }, properties: { distance: 3000, time: 600 } }]
  }) }));
  const route = await routeBetweenStops([first, second], 'drive', 'key');
  assert.equal(route.distance, 3000);
  assert.equal(mocked.mock.calls[0].arguments[0].searchParams.get('waypoints'), '15,73|16,74');
  mocked.mock.mockImplementation(async () => ({ ok: true, json: async () => ({ features: [] }) }));
  await assert.rejects(routeBetweenStops([first, second], 'walk', 'key'), /valid route/);
  await assert.rejects(routeBetweenStops([first], 'drive', 'key'), /2 and 20/);
});
