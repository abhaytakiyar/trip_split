import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { DEMO_UID, initialDemoProfile, updateDemoProfile } from './demoProfile.js';

const member = { id: 'me', uid: DEMO_UID, name: 'Before', upi: 'old@bank', photo: null };
const other = { id: 'other', uid: 'other-user', name: 'Other', upi: '', photo: null };
const trip = { memberUids: [DEMO_UID, 'other-user'], members: [member, other] };
const state = {
  trips: {
    first: trip,
    second: { memberUids: [DEMO_UID], members: [{ ...member, id: 'another' }] },
    deleted: { ...trip, deleted: true },
    removed: { ...trip, memberUids: ['other-user'] }
  },
  expenses: { first: { record: { amount: 10 } } }
};
const profile = { name: ' New name ', upi: ' test@bank ', photo: 'data:image/jpeg;base64,abc' };

test('updates the account and active trips without changing identities or history', () => {
  const updated = updateDemoProfile(state, DEMO_UID, profile);
  const expected = { name: 'New name', upi: 'test@bank', photo: profile.photo };
  assert.deepEqual(updated.demoProfile, expected);
  assert.deepEqual(updated.trips.first.members[0], { ...member, ...expected });
  assert.deepEqual(updated.trips.second.members[0], { ...member, id: 'another', ...expected });
  assert.deepEqual(updated.trips.first.members[1], other);
  assert.deepEqual(updated.trips.deleted, state.trips.deleted);
  assert.deepEqual(updated.trips.removed, state.trips.removed);
  assert.deepEqual(updated.expenses, state.expenses);
  assert.deepEqual(state.trips.first.members[0], member);
});

test('uses saved account details or a matching existing trip as the initial profile', () => {
  assert.deepEqual(initialDemoProfile(state, { uid: DEMO_UID, displayName: 'Before' }), { name: 'Before', upi: 'old@bank', photo: null });
  const differing = {
    trips: {
      first: { ...trip, members: [{ ...member, name: 'Another', upi: 'other@bank' }] },
      second: trip
    }
  };
  assert.deepEqual(initialDemoProfile(differing, { uid: DEMO_UID, displayName: 'Before' }), { name: 'Before', upi: 'old@bank', photo: null });
  const saved = updateDemoProfile(state, DEMO_UID, profile);
  assert.deepEqual(initialDemoProfile(saved, { uid: DEMO_UID, displayName: 'Before' }), saved.demoProfile);
  assert.deepEqual(initialDemoProfile({ trips: {} }, { uid: DEMO_UID, displayName: 'Test' }), { name: 'Test', upi: '', photo: null });
});

test('allows an account without trips and rejects non-demo users and invalid details', () => {
  assert.equal(updateDemoProfile({ trips: {} }, DEMO_UID, profile).demoProfile.name, 'New name');
  assert.throws(() => updateDemoProfile(state, 'other-user', profile), /Only the demo user/);
  assert.throws(() => updateDemoProfile(state, DEMO_UID, { ...profile, name: '  ' }), /Enter a name/);
  assert.throws(() => updateDemoProfile(state, DEMO_UID, { ...profile, name: 'x'.repeat(41) }), /Enter a name/);
  assert.throws(() => updateDemoProfile(state, DEMO_UID, { ...profile, upi: 'bad' }), /UPI ID/);
  assert.throws(() => updateDemoProfile(state, DEMO_UID, { ...profile, photo: 42 }), /profile photo/);
  assert.equal(updateDemoProfile(state, DEMO_UID, { ...profile, upi: '', photo: null }).demoProfile.photo, null);
});
