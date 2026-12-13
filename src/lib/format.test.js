import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { money, serializeCSV, tripBg } from './format.js';

test('photo overlay option preserves cover positioning and does not change theme backgrounds', () => {
  const themedTrip = { theme: 2 };
  assert.equal(tripBg(themedTrip, { lightCoverOverlay: true }), tripBg(themedTrip));
  const photoTrip = { cover: 'data:image/jpeg;base64,abc' };
  const background = tripBg(photoTrip, { lightCoverOverlay: true });
  assert.match(background, /url\(data:image\/jpeg;base64,abc\) center\/cover$/);
  assert.notEqual(background, tripBg(photoTrip));
});

test('money preserves two decimals in totals, large amounts, and zero balances', () => {
  assert.equal(money(123.45, 'INR'), '₹123.45');
  assert.equal(money(100000.5, 'INR'), '₹1,00,000.50');
  assert.equal(money(-0.00000000001, 'INR'), '₹0.00');
  assert.match(money(12, 'JPY'), /12\.00$/);
});

test('CSV export neutralizes spreadsheet formulas in text, including after whitespace', () => {
  assert.equal(
    serializeCSV([['=1+1', ' +2', '\t@cmd', '\rtext', '-10', '\uFEFF=1', '\uFF1D1']]),
    "\"'=1+1\",\"' +2\",\"'\t@cmd\",\"'\rtext\",\"'-10\",\"'\uFEFF=1\",\"'\uFF1D1\""
  );
});

test('CSV export preserves numbers and escapes ordinary text', () => {
  assert.equal(
    serializeCSV([[-10, 5.25, 'A "quoted", title', null], ['regular']]),
    '"-10","5.25","A ""quoted"", title",""\n"regular"'
  );
});
