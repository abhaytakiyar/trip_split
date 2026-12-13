import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { decodeExpense, encodeExpense } from './financialProof.js';

test('encodes multi-payer and exact split amounts as integer cents', () => {
  const source = { amount: 0.3, paidBy: 'a', payerAmounts: { a: 0.1, b: 0.2 }, splitType: 'exact', splits: { a: 0.2, b: 0.1 } };
  const encoded = encodeExpense(source);
  assert.deepEqual(encoded.financialIds, ['a', 'b', '', '', '', '', '', '', '', '']);
  assert.deepEqual(encoded.paidCents, [10, 20, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(encoded.splitValues, [20, 10, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(encoded.splits, undefined);
  const decoded = decodeExpense(encoded);
  assert.deepEqual(decoded.payerAmounts, source.payerAmounts);
  assert.deepEqual(decoded.splits, source.splits);
  assert.throws(() => decodeExpense({ ...encoded, paidCents: [10] }), /Invalid stored/);
  assert.throws(() => decodeExpense({ ...encoded, amount: 0.31 }), /Invalid stored/);
  assert.throws(() => encodeExpense({ amount: 0.301, paidBy: 'a', splitType: 'equal', splits: { a: 1 } }), /at most two/);
  assert.throws(() => encodeExpense({ amount: 1, paidBy: 'a', splitType: 'exact', splits: { a: 0.001 } }), /at most two/);
});
