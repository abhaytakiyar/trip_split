export function paymentsOf(expense) {
  if (expense.payerAmounts && Object.keys(expense.payerAmounts).length) return expense.payerAmounts;
  return { [expense.paidBy]: expense.amount };
}

export function confirmedSettlements(payments) {
  return payments.filter((payment) => payment.status === 'confirmed').map((payment) => ({
    ...payment, id: `payment-${payment.id}`, type: 'settlement', title: 'Settlement', category: 'other', splits: {},
    expenseId: payment.expenseId || null
  }));
}

export function amountInCents(value) {
  const text = String(value).trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(result) ? result : null;
}

export function validatePayerAmounts(amount, amounts) {
  const total = amountInCents(amount);
  if (total === null || total <= 0 || total >= 10000000000) throw new Error('Enter a valid expense amount with up to 2 decimal places');
  const entries = [];
  for (const [id, value] of Object.entries(amounts)) {
    if (String(value).trim() === '') continue;
    const contribution = amountInCents(value);
    if (contribution === null || contribution < 0) throw new Error('Enter valid payer amounts with up to 2 decimal places');
    if (contribution > 0) entries.push([id, contribution]);
  }
  if (entries.length < 2) throw new Error('Enter amounts for at least two payers, or choose one payer');
  if (entries.reduce((sum, [, contribution]) => sum + contribution, 0) !== total) {
    throw new Error('Payer amounts must add up to the expense total');
  }
  return Object.fromEntries(entries.map(([id, contribution]) => [id, contribution / 100]));
}

export function exactSplitsMatch(amount, splits) {
  const total = amountInCents(amount);
  if (total === null || total <= 0) return false;
  const values = Object.values(splits).map((value) => amountInCents(value));
  return values.length > 0 && values.every((value) => value !== null)
    && values.reduce((sum, value) => sum + value, 0) === total;
}
