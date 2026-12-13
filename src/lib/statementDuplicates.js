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
