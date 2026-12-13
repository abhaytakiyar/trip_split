import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatCurrencyInput, parseCurrencyInput } from './currencyInput.js';

test('formats Indian and international grouping without rounding or losing decimals', () => {
  assert.equal(formatCurrencyInput('12345678.50', 'INR'), '1,23,45,678.50');
  assert.equal(formatCurrencyInput('12345678.50', 'NPR'), '1,23,45,678.50');
  assert.equal(formatCurrencyInput('12345678.50', 'USD'), '12,345,678.50');
  assert.equal(formatCurrencyInput('1000.', 'EUR'), '1,000.');
  assert.equal(formatCurrencyInput('', 'JPY'), '');
  assert.equal(formatCurrencyInput(undefined, 'JPY'), '');
  assert.equal(formatCurrencyInput('12345678901234567890', 'USD'), '12,345,678,901,234,567,890');
});

test('parses formatted edits and rejects invalid or over-precise values', () => {
  assert.equal(parseCurrencyInput('1,23,456.50'), '123456.50');
  assert.equal(parseCurrencyInput('.5'), '0.5');
  assert.equal(parseCurrencyInput(''), '');
  assert.equal(parseCurrencyInput('1.234'), null);
  assert.equal(parseCurrencyInput('-5'), null);
  assert.equal(parseCurrencyInput('1e3'), null);
});
