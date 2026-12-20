import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { autoEndDateUpdate, effectiveEndDate } from './tripDates.js';

test('automatic end date follows the latest active expense', () => {
  const trip = { startDate: '2026-12-18', endDate: '', endDateAuto: true };
  assert.deepEqual(autoEndDateUpdate(trip, [
    { date: '2026-12-20', type: 'expense' },
    { date: '2026-12-22', type: 'expense' },
    { date: '2026-12-25', type: 'expense', deleted: true }
  ]), { endDate: '2026-12-22' });
  assert.equal(effectiveEndDate(trip), '2026-12-18');
});

test('explicit end dates are not changed automatically', () => {
  const trip = { startDate: '2026-12-18', endDate: '2026-12-24', endDateAuto: false };
  assert.equal(autoEndDateUpdate(trip, [{ date: '2026-12-30', type: 'expense' }]), null);
});
