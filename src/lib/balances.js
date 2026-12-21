import { amountInCents, paymentsOf } from './payments.js';

/** Returns { memberId: owedAmount } for one expense. */
export function shareOf(exp) {
  const splits = exp.splits || {};
  const ids = Object.keys(splits).filter((k) => Number(splits[k]) > 0);
  if (exp.personal) return paymentsOf(exp);
  if (!ids.length) return { [exp.paidBy]: exp.amount };
  if (exp.splitType === 'exact') {
    return Object.fromEntries(ids.map((id) => [id, Number(splits[id])]));
  }
  const weights = ids.map((id) => (exp.splitType === 'shares' ? Number(splits[id]) : 1));
  const total = weights.reduce((a, b) => a + b, 0);
  return Object.fromEntries(ids.map((id, i) => [id, (exp.amount * weights[i]) / total]));
}

export function trackedExpenseTotal(expenses) {
  return expenses
    .filter((expense) => expense.type !== 'settlement')
    .reduce((total, expense) => total + (Number(expense.amount) || 0), 0);
}

export function filterAndSortSplurges(expenses, { category = 'all', payer = 'all', range = 'all', sort = 'amount-desc' } = {}) {
  const filtered = expenses.filter((expense) => {
    if (expense.type === 'settlement') return false;
    if (category !== 'all' && expense.category !== category) return false;
    if (payer !== 'all') {
      const payers = expense.payerAmounts && Object.keys(expense.payerAmounts).length
        ? Object.keys(expense.payerAmounts)
        : [expense.paidBy];
      if (!payers.includes(payer)) return false;
    }
    if (range === 'under-500' && expense.amount >= 500) return false;
    if (range === '500-1000' && (expense.amount < 500 || expense.amount >= 1000)) return false;
    if (range === '1000-5000' && (expense.amount < 1000 || expense.amount >= 5000)) return false;
    if (range === '5000-plus' && expense.amount < 5000) return false;
    return true;
  });
  return [...filtered].sort((first, second) => {
    if (sort === 'amount-asc') return first.amount - second.amount;
    if (sort === 'date-desc') return (second.date || '').localeCompare(first.date || '');
    if (sort === 'date-asc') return (first.date || '').localeCompare(second.date || '');
    return second.amount - first.amount;
  });
}

export function computeBalances(members, expenses) {
  const net = Object.fromEntries(members.map((m) => [m.id, 0]));
  const paid = Object.fromEntries(members.map((m) => [m.id, 0]));
  const consumed = Object.fromEntries(members.map((m) => [m.id, 0]));
  for (const e of expenses) {
    if (e.type === 'settlement') {
      net[e.paidBy] = (net[e.paidBy] || 0) + e.amount;
      net[e.to] = (net[e.to] || 0) - e.amount;
      continue;
    }
    for (const [id, amount] of Object.entries(paymentsOf(e))) {
      paid[id] = (paid[id] || 0) + amount;
      net[id] = (net[id] || 0) + amount;
    }
    for (const [id, amt] of Object.entries(shareOf(e))) {
      net[id] = (net[id] || 0) - amt;
      consumed[id] = (consumed[id] || 0) + amt;
    }
  }
  return { net, paid, consumed };
}

export function expenseSettlementProgress(members, expense, payments = []) {
  if (!expense || expense.type === 'settlement') return null;
  const linked = payments.filter((payment) => payment.expenseId === expense.id && payment.kind === 'expense_settlement');
  const confirmed = linked.filter((payment) => payment.status === 'confirmed');
  const pending = linked.filter((payment) => payment.status === 'pending');
  const asSettlement = (payment) => ({
    id: `expense-payment-${payment.id}`,
    type: 'settlement',
    paidBy: payment.paidBy,
    to: payment.to,
    amount: (payment.amountCents || amountInCents(payment.amount) || 0) / 100
  });
  const originalDebts = simplifyDebts(computeBalances(members, [expense]).net);
  const originalCents = originalDebts.reduce((sum, debt) => sum + (amountInCents(debt.amount) || 0), 0);
  if (originalCents === 0) {
    return { originalCents: 0, settledCents: 0, remainingCents: 0, pendingCents: 0, remainingDebts: [], availableDebts: [], status: 'not_applicable' };
  }
  const confirmedDebts = simplifyDebts(computeBalances(members, [expense, ...confirmed.map(asSettlement)]).net);
  const availableDebts = simplifyDebts(computeBalances(members, [expense, ...confirmed.map(asSettlement), ...pending.map(asSettlement)]).net);
  const remainingCents = confirmedDebts.reduce((sum, debt) => sum + (amountInCents(debt.amount) || 0), 0);
  const settledCents = Math.max(originalCents - remainingCents, 0);
  const pendingCents = pending.reduce((sum, payment) => sum + (payment.amountCents || amountInCents(payment.amount) || 0), 0);
  return {
    originalCents,
    settledCents,
    remainingCents,
    pendingCents,
    remainingDebts: confirmedDebts,
    availableDebts,
    status: originalCents === 0 ? 'not_applicable'
      : remainingCents === 0 ? 'settled'
        : settledCents > 0 ? 'partial' : 'pending'
  };
}

export function unavailableSettlementRecipients(progresses, membersById, memberUids, viewerId) {
  if (!viewerId) return [];
  const recipients = new Map();
  for (const progress of progresses) {
    for (const debt of progress?.availableDebts || []) {
      const member = membersById[debt.to];
      if (debt.from === viewerId && member && (!member.uid || !memberUids.includes(member.uid))) {
        recipients.set(debt.to, member);
      }
    }
  }
  return [...recipients.values()];
}

/** Greedy minimal cash-flow: fewest transfers to settle everyone. */
export function simplifyDebts(net) {
  const cred = [], debt = [];
  for (const [id, v] of Object.entries(net)) {
    const r = Math.round(v * 100) / 100;
    if (r > 0.009) cred.push({ id, v: r });
    else if (r < -0.009) debt.push({ id, v: -r });
  }
  cred.sort((a, b) => b.v - a.v);
  debt.sort((a, b) => b.v - a.v);
  const out = [];
  let i = 0, j = 0;
  while (i < debt.length && j < cred.length) {
    const amt = Math.min(debt[i].v, cred[j].v);
    out.push({ from: debt[i].id, to: cred[j].id, amount: Math.round(amt * 100) / 100 });
    debt[i].v -= amt; cred[j].v -= amt;
    if (debt[i].v < 0.01) i++;
    if (cred[j].v < 0.01) j++;
  }
  return out;
}
