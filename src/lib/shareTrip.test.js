import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { cameraQrErrorMessage, inviteCodeFromQrPayload, shareTripInvite } from './shareTrip.js';

function setup(t, navigator) {
  const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const previousLocation = Object.getOwnPropertyDescriptor(globalThis, 'location');
  Object.defineProperty(globalThis, 'navigator', { value: navigator, configurable: true });
  Object.defineProperty(globalThis, 'location', { value: { origin: 'https://example.test' }, configurable: true });
  t.after(() => {
    if (previousNavigator) Object.defineProperty(globalThis, 'navigator', previousNavigator);
    else delete globalThis.navigator;
    if (previousLocation) Object.defineProperty(globalThis, 'location', previousLocation);
    else delete globalThis.location;
  });
}

const trip = { name: 'Test trip', joinCode: 'ABC123' };

test('shares the trip invitation with the native share API', async (t) => {
  let shared;
  setup(t, { share: async (data) => { shared = data; } });
  assert.equal(await shareTripInvite(trip), 'shared');
  assert.equal(shared.url, 'https://example.test/join/ABC123');
  assert.match(shared.text, /Code: ABC123/);
});

test('copies the invitation when native sharing is unavailable', async (t) => {
  let copied;
  setup(t, { clipboard: { writeText: async (text) => { copied = text; } } });
  assert.equal(await shareTripInvite(trip), 'copied');
  assert.match(copied, /https:\/\/example\.test\/join\/ABC123/);
});

test('shares the six-character invite code separately from the private link', async (t) => {
  let copied;
  setup(t, { clipboard: { writeText: async (text) => { copied = text; } } });
  await shareTripInvite({ ...trip, joinCode: '0123456789ABCDEF0123456789ABCDEF', shortCode: 'ABC234' });
  assert.match(copied, /Code: ABC234/);
  assert.match(copied, /join\/0123456789ABCDEF0123456789ABCDEF/);
});

test('reports when sharing is unavailable or fails', async (t) => {
  const navigator = {};
  setup(t, navigator);
  await assert.rejects(shareTripInvite(trip), /Sharing is unavailable/);
  navigator.clipboard = { writeText: async () => { throw new Error('Clipboard denied'); } };
  await assert.rejects(shareTripInvite(trip), /Clipboard denied/);
});

test('accepts only valid TripSplit invitation URLs from QR payloads', () => {
  assert.equal(inviteCodeFromQrPayload('https://tripsplit.app/join/0123456789ABCDEF0123456789ABCDEF'), '0123456789ABCDEF0123456789ABCDEF');
  assert.equal(inviteCodeFromQrPayload('https://tripsplit.app/join/ABC234'), 'ABC234');
  assert.equal(inviteCodeFromQrPayload('https://tripsplit.app/join/GOA26X'), 'GOA26X');
  assert.equal(inviteCodeFromQrPayload('https://tripsplit.app/trip/0123456789ABCDEF0123456789ABCDEF'), null);
  assert.equal(inviteCodeFromQrPayload('https://evil.example/anything'), null);
  assert.equal(inviteCodeFromQrPayload('not a link'), null);
});

test('turns browser camera errors into actionable messages', () => {
  assert.match(cameraQrErrorMessage({ name: 'NotAllowedError' }), /permission was denied/i);
  assert.match(cameraQrErrorMessage({ name: 'NotFoundError' }), /No camera was found/i);
  assert.match(cameraQrErrorMessage({ name: 'NotReadableError' }), /camera is busy/i);
  assert.match(cameraQrErrorMessage({ name: 'SecurityError', message: 'Not allowed on insecure origin' }), /secure address.*invite code/i);
});
