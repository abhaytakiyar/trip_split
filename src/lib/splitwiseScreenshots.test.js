import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { parseSplitwiseCSV } from './splitwiseImport.js';
import { screenshotSuggestions } from './splitwiseScreenshots.js';

const data = parseSplitwiseCSV(`Date,Description,Category,Cost,Currency,Alex Smith,Sam Jones
2024-09-22,Bikaner,Food,45,INR,-22.50,22.50
2024-09-18,Dinner,Food,684,INR,342,-342
2024-09-15,Garden Galleria Crispy Roll,Food,80,INR,40,-40`, 'INR');

test('marks clear screenshot matches ready while keeping truncated titles for review', () => {
  const result = screenshotSuggestions([
    'September 2024\nSept = Bikaner you lent\n22 You paid ¥45.00 322.50',
    'September 2024\nSept = Dinner you borrowed\n18 Alex S. paid 2684.00 3342.00\nSept Garden Galleria Crispy... you borrowed\n15 Alex S. paid 80.00 340.00'
  ], data, 1);
  assert.deepEqual(result.matches[0].entries, { 0: { paid: '0.00', owed: '22.50' }, 1: { paid: '45.00', owed: '22.50' } });
  assert.deepEqual(result.matches[1].entries, { 0: { paid: '684.00', owed: '342.00' }, 1: { paid: '0.00', owed: '342.00' } });
  assert.equal(result.matches[0].clear, true);
  assert.equal(result.matches[1].clear, true);
  assert.equal(result.matches[2].clear, false);
  assert.deepEqual(result.conflicts, []);
});

test('does not fill ambiguous matches, conflicting screenshots, or invalid shares', () => {
  const line = 'September 2024\nSept = Bikaner you lent\n22 You paid ¥45.00 322.50';
  assert.deepEqual(screenshotSuggestions([line], { ...data, expenses: [data.expenses[0], { ...data.expenses[0], key: 99 }] }, 1), { matches: {}, conflicts: [] });
  assert.deepEqual(screenshotSuggestions([line, 'September 2024\nSept = Bikaner you borrowed\n22 Alex S. paid ¥45.00 322.50'], data, 1), { matches: {}, conflicts: [0] });
  assert.deepEqual(screenshotSuggestions([line], { ...data, expenses: [{ ...data.expenses[0], net: [5000, -5000] }] }, 1), { matches: {}, conflicts: [0] });
  assert.deepEqual(screenshotSuggestions(['September 2024\nSept = Dinner\n18 Alex S. paid 200.00'], data, 1), { matches: {}, conflicts: [] });
  assert.throws(() => screenshotSuggestions([line], data, -1), /Choose who/);
});

test('avoids matching different years and ambiguous payer names', () => {
  const line = 'September 2024\nSept = Dinner you borrowed\n18 Alex S. paid 2684.00 3342.00';
  assert.deepEqual(screenshotSuggestions([line], { ...data, expenses: [{ ...data.expenses[1], date: '2023-09-18' }] }, 1), { matches: {}, conflicts: [] });
  assert.deepEqual(screenshotSuggestions([line], { ...data, members: ['Alex Smith', 'Alex Stone'] }, 0), { matches: {}, conflicts: [] });
});

test('requires review when year or displayed balance evidence is missing or inconsistent', () => {
  const rows = [
    'Sept = Bikaner you lent\n22 You paid ¥45.00 322.50',
    'September 2024\nSept = Bikaner you lent\n22 You paid ¥45.00'
  ];
  for (const text of rows) assert.equal(screenshotSuggestions([text], data, 1).matches[0].clear, false);
  const clear = 'September 2024\nSept = Bikaner you lent\n22 You paid ¥45.00 322.50';
  const conflicting = [
    'September 2024\nSept = Bikaner you borrowed\n22 You paid ¥45.00 322.50',
    'September 2024\nSept = Bikaner you lent\n22 You paid ¥45.00 324.50'
  ];
  for (const text of conflicting) assert.deepEqual(screenshotSuggestions([clear, text], data, 1), { matches: {}, conflicts: [0] });
});

test('matches OCR misread of you and missing letter-number spacing without auto-confirming', () => {
  const csv = `Date,Description,Category,Cost,Currency,Alex Smith,Sam Jones
2024-09-14,Pari chowk Metro to Sec 79,Transport,100,INR,-50,50`;
  const trip = parseSplitwiseCSV(csv, 'INR');
  const text = 'September 2024\nSept W@W Pari chowk Metro to Sec79 you lent\n14 bal Vou paid 2100.00 250.00';
  const result = screenshotSuggestions([text], trip, 1);
  assert.deepEqual(result.matches[0], {
    entries: { 0: { paid: '0.00', owed: '50.00' }, 1: { paid: '100.00', owed: '50.00' } }, clear: false
  });
  const ambiguous = { ...trip, members: ['Alex Smith', 'Sam Jones', 'Vou'], expenses: [{ ...trip.expenses[0], net: [-5000, 5000, 0] }] };
  assert.deepEqual(screenshotSuggestions([text], ambiguous, 1), { matches: {}, conflicts: [0] });
  const duplicate = { ...trip, expenses: [trip.expenses[0], { ...trip.expenses[0], key: 1 }] };
  assert.deepEqual(screenshotSuggestions([text], duplicate, 1), { matches: {}, conflicts: [] });
});

test('uses a unique date, payer and amount fallback for OCR title misreads', () => {
  const text = 'September 2024\nSept G@rbled M1sread you lent\n22 Sam J. paid 45.00 22.50';
  const result = screenshotSuggestions([text], data, 1);
  assert.equal(result.matches[0].clear, false);
  assert.deepEqual(result.matches[0].entries, {
    0: { paid: '0.00', owed: '22.50' },
    1: { paid: '45.00', owed: '22.50' }
  });
});
