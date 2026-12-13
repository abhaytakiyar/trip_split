import { amountInCents } from './payments.js';

function positiveCents(value) {
  const cents = amountInCents(value);
  if (cents === null || cents <= 0) throw new Error('Expense amounts must be positive values with at most two decimal places.');
  return cents;
}

export function encodeExpense(expense) {
  const amountCents = positiveCents(expense.amount);
  if (amountCents >= 10000000000) throw new Error('Expense amount is too large.');
  if (!['equal', 'shares', 'exact'].includes(expense.splitType)) throw new Error('Expense split type is invalid.');
  if (!expense.splits || typeof expense.splits !== 'object' || Array.isArray(expense.splits)) throw new Error('Expense splits are invalid.');
  const payments = expense.payerAmounts && Object.keys(expense.payerAmounts).length
    ? expense.payerAmounts : { [expense.paidBy]: expense.amount };
  const ids = [...new Set([expense.paidBy, ...Object.keys(payments), ...Object.keys(expense.splits)])];
  if (ids.length > 10 || ids.some((id) => typeof id !== 'string' || !id)) throw new Error('Expense participants are invalid.');
  const financialIds = [...ids, ...Array(10 - ids.length).fill('')];
  const paidCents = financialIds.map((id) => (
    Object.prototype.hasOwnProperty.call(payments, id) ? positiveCents(payments[id]) : 0
  ));
  const splitValues = financialIds.map((id) => (
    Object.prototype.hasOwnProperty.call(expense.splits, id)
      ? expense.splitType === 'exact' ? positiveCents(expense.splits[id]) : expense.splits[id]
      : 0
  ));
  if (paidCents[0] <= 0) throw new Error('The selected payer must have a contribution.');
  if (paidCents.reduce((sum, value) => sum + value, 0) !== amountCents) throw new Error('Payer amounts must add up to the expense total.');
  if (splitValues.some((value) => !Number.isSafeInteger(value) || value < 0)
    || (expense.splitType === 'equal' && splitValues.some((value) => value > 1))) throw new Error('Expense splits are invalid.');
  const splitTotal = splitValues.reduce((sum, value) => sum + value, 0);
  if (splitTotal >= 10000000000) throw new Error('Expense splits are too large.');
  if (!expense.personal && (splitTotal <= 0 || (expense.splitType === 'exact' && splitTotal !== amountCents))) {
    throw new Error('Expense splits must add up to the total.');
  }
  const encoded = { ...expense, amountCents, financialVersion: 3, financialIds, paidCents, splitValues, payerIndex: ids.indexOf(expense.paidBy) };
  delete encoded.splits;
  delete encoded.payerAmounts;
  delete encoded.financialProof;
  return encoded;
}

export function decodeExpense(expense) {
  if (expense.financialVersion === undefined || expense.financialVersion === null) return expense;
  if (expense.financialVersion !== 3) throw new Error('Unsupported expense format.');
  const { financialIds: ids, paidCents: paid, splitValues: splits, amountCents, payerIndex } = expense;
  const invalid = !Array.isArray(ids) || !Array.isArray(paid) || !Array.isArray(splits)
    || ids.length !== 10 || paid.length !== 10 || splits.length !== 10
    || ids.some((id) => typeof id !== 'string')
    || new Set(ids.filter(Boolean)).size !== ids.filter(Boolean).length
    || paid.some((value, i) => !Number.isSafeInteger(value) || value < 0 || (!ids[i] && value !== 0))
    || splits.some((value, i) => !Number.isSafeInteger(value) || value < 0 || (!ids[i] && value !== 0))
    || !Number.isSafeInteger(amountCents) || amountCents <= 0 || amountCents >= 10000000000
    || expense.amount !== amountCents / 100 || paid.reduce((sum, value) => sum + value, 0) !== amountCents
    || !Number.isInteger(payerIndex) || payerIndex < 0 || payerIndex >= 10
    || !expense.paidBy || ids[payerIndex] !== expense.paidBy || paid[payerIndex] <= 0
    || !['exact', 'equal', 'shares'].includes(expense.splitType)
    || (expense.personal !== undefined && typeof expense.personal !== 'boolean')
    || (expense.splitType === 'equal' && splits.some((value) => value > 1))
    || splits.reduce((sum, value) => sum + value, 0) >= 10000000000
    || (!expense.personal && (splits.reduce((sum, value) => sum + value, 0) <= 0
      || (expense.splitType === 'exact' && splits.reduce((sum, value) => sum + value, 0) !== amountCents)));
  if (invalid) throw new Error('Invalid stored expense data. Review this trip before using its balances.');
  const payers = expense.financialIds.flatMap((id, i) => expense.paidCents[i] > 0 ? [[id, expense.paidCents[i] / 100]] : []);
  return {
    ...expense,
    payerAmounts: payers.length > 1 ? Object.fromEntries(payers) : null,
    splits: Object.fromEntries(expense.financialIds.flatMap((id, i) => expense.splitValues[i] > 0
      ? [[id, expense.splitType === 'exact' ? expense.splitValues[i] / 100 : expense.splitValues[i]]] : []))
  };
}
