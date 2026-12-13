import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendarDate, calendarDays, clampCalendarDate, moveDay, moveMonth } from './calendar.js';

test('calendar builds full weeks and respects leap years', () => {
  const days = calendarDays('2024-02-29');
  assert.equal(days.length, 35);
  assert.equal(days[0], '2024-01-28');
  assert.ok(days.includes('2024-02-29'));
  assert.equal(moveDay('2024-02-28', 1), '2024-02-29');
  assert.equal(calendarDate('2023-02-29'), null);
});

test('calendar uses only the weeks needed for each month', () => {
  assert.equal(calendarDays('2026-02-01').length, 28);
  assert.equal(calendarDays('2026-10-01').length, 35);
  const sixWeeks = calendarDays('2026-08-01');
  assert.equal(sixWeeks.length, 42);
  assert.ok(sixWeeks.includes('2026-08-31'));
});

test('month navigation clamps end-of-month and handles year boundaries', () => {
  assert.equal(moveMonth('2024-01-31', 1), '2024-02-29');
  assert.equal(moveMonth('2023-01-31', 1), '2023-02-28');
  assert.equal(moveMonth('2024-12-31', 1), '2025-01-31');
  assert.equal(moveMonth('0001-01-01', -1), null);
  assert.equal(moveDay('9999-12-31', 1), null);
  assert.equal(clampCalendarDate('2024-01-01', '2024-02-01', ''), '2024-02-01');
});
