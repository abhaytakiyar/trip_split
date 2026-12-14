import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RELEASE_NOTES, SEEN_RELEASE_KEY, unseenReleases, unseenReleasesForUser } from './releaseNotes.js';

const releases = [
  { version: '1.2.0' },
  { version: '1.1.1' },
  { version: '1.1.0' },
  { version: '1.0.0' }
];
const release = (version) => RELEASE_NOTES.find((item) => item.version === version);

test('shows the current release on a device with no recorded release', () => {
  assert.deepEqual(unseenReleases(releases, '1.2.0', null), [releases[0]]);
  assert.deepEqual(unseenReleases(releases, '1.2.0', 'unknown'), [releases[0]]);
});

test('shows all missed releases, including patch versions, once', () => {
  assert.deepEqual(unseenReleases(releases, '1.2.0', '1.1.0'), releases.slice(0, 2));
  assert.deepEqual(unseenReleases(releases, '1.2.0', '1.2.0'), []);
});

test('includes v1.3 as the latest release', () => {
  assert.equal(release('1.3.0')?.version, '1.3.0');
});

test('includes v1.4 as the latest release', () => {
  assert.equal(RELEASE_NOTES[0].version, '1.4.0');
});

test('does not announce a newer or unavailable release when running an older build', () => {
  assert.deepEqual(unseenReleases(releases, '1.1.0', '1.2.0'), []);
  assert.deepEqual(unseenReleases(releases.slice(1), '1.1.1', '1.2.0'), []);
  assert.deepEqual(unseenReleases(releases, '1.2.0', '1.3.0-beta.1'), []);
  assert.deepEqual(unseenReleases(releases, '1.2.0', '1.2.0-beta.1'), [releases[0]]);
  assert.deepEqual(unseenReleases(releases, '2.0.0', '1.0.0'), []);
});

test('shows consolidated v1.0 once even when the previous notice history recorded v1.1', () => {
  const entries = new Map([
    ['tripsplit-seen-release', '1.1.0'],
    ['tripsplit-seen-release:alice', '1.1.0']
  ]);
  const storage = { getItem: (key) => entries.get(key) ?? null };

  assert.deepEqual(unseenReleasesForUser(storage, 'alice', '1.0.0'), [release('1.0.0')]);
  entries.set(`${SEEN_RELEASE_KEY}:alice`, '1.0.0');
  assert.deepEqual(unseenReleasesForUser(storage, 'alice', '1.0.0'), []);
  assert.deepEqual(unseenReleasesForUser(storage, 'bob', '1.0.0'), [release('1.0.0')]);
});

test('shows v1.1 after a user has seen v1.0', () => {
  const entries = new Map([[`${SEEN_RELEASE_KEY}:alice`, '1.0.0']]);
  const storage = { getItem: (key) => entries.get(key) ?? null };

  assert.deepEqual(unseenReleasesForUser(storage, 'alice', '1.1.0'), [release('1.1.0')]);
  entries.set(`${SEEN_RELEASE_KEY}:alice`, '1.1.0');
  assert.deepEqual(unseenReleasesForUser(storage, 'alice', '1.1.0'), []);
});

test('shows v1.2 after a user has seen v1.1', () => {
  const entries = new Map([[`${SEEN_RELEASE_KEY}:alice`, '1.1.0']]);
  const storage = { getItem: (key) => entries.get(key) ?? null };

  assert.deepEqual(unseenReleasesForUser(storage, 'alice', '1.2.0'), [release('1.2.0')]);
  entries.set(`${SEEN_RELEASE_KEY}:alice`, '1.2.0');
  assert.deepEqual(unseenReleasesForUser(storage, 'alice', '1.2.0'), []);
});
