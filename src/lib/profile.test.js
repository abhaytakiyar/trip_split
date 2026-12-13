import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { normalizeProfile } from './profile.js';

test('normalizes valid profile fields and rejects invalid values', () => {
  assert.deepEqual(normalizeProfile({ name: '  Sam  ', upi: ' sam@bank ', photo: null }), { name: 'Sam', upi: 'sam@bank', photo: null });
  assert.throws(() => normalizeProfile({ name: ' ', upi: '', photo: null }), /name/);
  assert.throws(() => normalizeProfile({ name: 'Sam', upi: 'invalid', photo: null }), /UPI/);
  assert.throws(() => normalizeProfile({ name: 'Sam', upi: '', photo: 'javascript:alert(1)' }), /photo/);
  assert.throws(() => normalizeProfile({ name: 'Sam', upi: '', photo: `data:image/jpeg;base64,${'a'.repeat(100000)}` }), /photo/);
});
