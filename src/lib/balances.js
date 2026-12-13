import { paymentsOf } from './payments.js';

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
