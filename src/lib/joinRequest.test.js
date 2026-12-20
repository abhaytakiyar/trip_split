import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { applyJoinRequestMember } from './joinRequest.js';

const photo = 'data:image/jpeg;base64,abc';

test('approved code joins copy the requester photo to a new trip member', () => {
  const result = applyJoinRequestMember([], 'user-1', { name: 'Sam', photo }, null);
  assert.equal(result.members[result.index].photo, photo);
  assert.equal(result.added, true);
});

test('claiming a guest uses the request photo without replacing an existing guest photo', () => {
  const guest = { id: 'guest-1', name: 'Sam', uid: null, photo: null, upi: '' };
  const claimed = applyJoinRequestMember([guest], 'user-1', { name: 'Sam', photo }, guest.id);
  assert.equal(claimed.members[claimed.index].photo, photo);
  assert.equal(claimed.added, false);

  const existingPhoto = { ...guest, photo: 'https://example.com/avatar.jpg' };
  const preserved = applyJoinRequestMember([existingPhoto], 'user-1', { name: 'Sam', photo }, guest.id);
  assert.equal(preserved.members[preserved.index].photo, existingPhoto.photo);
});

test('older requests without a photo still join with the initials fallback', () => {
  const result = applyJoinRequestMember([], 'user-1', { name: 'Sam' }, null);
  assert.equal(result.members[result.index].photo, null);
});
