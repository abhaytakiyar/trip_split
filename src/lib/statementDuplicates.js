import { paymentsOf } from './payments.js';

export function possibleStatementDuplicate(row, rows, expenses, payer) {
  const amount = Number(row.amount);
  if (!row.date || !Number.isFinite(amount) || amount <= 0 || !row.isDebit) return false;
  const cents = Math.round(amount * 100);
  return expenses.some((expense) => expense.type !== 'settlement' && expense.date === row.date
      && paymentsOf(expense)[payer] != null && Math.round(paymentsOf(expense)[payer] * 100) === cents)
    || rows.some((other) => other.key !== row.key && other.isDebit && other.date === row.date
      && Math.round(Number(other.amount) * 100) === cents);
}

export async function sha256File(file) {
  if (!file || !crypto.subtle) throw new Error('Duplicate image checking is not available in this browser.');
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function receiptDuplicateWarning({ fileHash, merchant, date, amount, receipts = [] }) {
  const cents = Math.round(Number(amount) * 100);
  return receipts.some((receipt) =>
    (fileHash && receipt.fileHash === fileHash)
    || (receipt.date === date && Math.round(Number(receipt.amount) * 100) === cents
      && (!merchant || !receipt.merchant || receipt.merchant.toLowerCase() === merchant.toLowerCase()))
  );
}
