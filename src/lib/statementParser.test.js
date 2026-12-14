import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { findDate, parsePastedText, parseStatement, reconcileStatementTransactions } from './statementParser.js';
import { cleanMerchant } from './classifier.js';
import { possibleStatementDuplicate } from './statementDuplicates.js';

test('parses an undated card transaction without inventing a date', () => {
  const [transaction] = parsePastedText('Hi! Your txn of ₹80.00 at Sample Merchant on your credit card was successful.');
  assert.equal(transaction.date, null);
  assert.equal(transaction.amount, 80);
  assert.equal(transaction.isDebit, true);
  assert.equal(cleanMerchant(transaction.description), 'Sample Merchant');
});

test('parses dated messages and leaves credits out of expenses', () => {
  const transactions = parsePastedText([
    'Rs.450.00 debited on 12-03-26 to VPA shop@bank',
    'Rs.100.00 credited on 13-03-26 to your account',
    'Your txn of ₹80.00 at Sample Merchant was refunded.',
    'Rs.90.00 credited to your account.'
  ].join('\n'));
  assert.deepEqual(transactions.map(({ date, amount, isDebit }) => ({ date, amount, isDebit })), [
    { date: '2026-03-12', amount: 450, isDebit: true },
    { date: '2026-03-13', amount: 100, isDebit: false },
    { date: null, amount: 80, isDebit: false },
    { date: null, amount: 90, isDebit: false }
  ]);
});

test('ignores failed transactions and uses the transaction amount, not the balance', () => {
  const transactions = parsePastedText([
    'Your txn of ₹80.00 at Sample Merchant was declined.',
    'Rs.450.00 spent at Sample Merchant. Available balance Rs.2000.00.'
  ].join('\n'));
  assert.equal(transactions.length, 1);
  assert.equal(transactions[0].amount, 450);
  assert.equal(transactions[0].isDebit, true);
});

test('undated text files still require a statement date', async () => {
  const file = { name: 'statement.txt', text: async () => 'Your txn of ₹80.00 at Sample Merchant was successful.' };
  assert.deepEqual(await parseStatement(file), []);
});

test('rejects invalid calendar dates and ignores failed dated messages', () => {
  assert.equal(findDate('2026-02-30'), null);
  assert.equal(findDate('2024-02-29').iso, '2024-02-29');
  assert.deepEqual(parsePastedText('Rs.80.00 debited on 12-03-26 but declined.'), []);
});

test('finds possible duplicates within an import and against existing payments', () => {
  const first = { key: 0, date: '2026-03-12', amount: 80, isDebit: true };
  const second = { key: 1, date: '2026-03-12', amount: '80.00', isDebit: true };
  assert.equal(possibleStatementDuplicate(first, [first, second], [], 'me'), true);
  assert.equal(possibleStatementDuplicate(first, [first], [{ type: 'expense', date: first.date, paidBy: 'me', amount: 80 }], 'me'), true);
  assert.equal(possibleStatementDuplicate(first, [first], [{ type: 'settlement', date: first.date, paidBy: 'me', amount: 80 }], 'me'), false);
  assert.equal(possibleStatementDuplicate(first, [first], [{ type: 'expense', date: first.date, paidBy: 'other', amount: 80 }], 'me'), false);
  assert.equal(possibleStatementDuplicate({ ...first, isDebit: false }, [first], [], 'me'), false);
});

test('rejects unsupported and oversized bank documents before parsing', async () => {
  await assert.rejects(parseStatement({ name: 'file.docx', size: 12 }), /Choose a PDF/);
  await assert.rejects(parseStatement({ name: 'file.png', size: 16 * 1024 * 1024 }), /15 MB/);
});

test('preserves OCR metadata and reconciles running balances', () => {
  const transactions = [
    { date: '2026-03-12', amount: 100, isDebit: true, balanceAfter: 900, pageNumber: 2, engine: 'tesseract', confidence: 0.82, referenceNumber: 'UTR123456' },
    { date: '2026-03-13', amount: 50, isDebit: false, balanceAfter: 950, pageNumber: 2, engine: 'tesseract', confidence: 0.91 }
  ];
  const reconciled = reconcileStatementTransactions(transactions);
  assert.equal(reconciled[0].balanceMismatch, undefined);
  assert.equal(reconciled[1].balanceMismatch, false);
  assert.equal(transactions[0].pageNumber, 2);
  assert.equal(transactions[0].referenceNumber, 'UTR123456');
});
