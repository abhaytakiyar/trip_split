import { decodeExpense, encodeExpense } from './financialProof.js';

function validId(id) {
  return typeof id === 'string' && id.length > 0 && !id.includes('/');
}

export function planMigration(snapshot, review) {
  if (!snapshot || !Array.isArray(snapshot.trips) || !review || typeof review.verifiedOwners !== 'object'
    || !review.verifiedOwners || Array.isArray(review.verifiedOwners)) throw new Error('Invalid snapshot or ownership review format.');
  const plans = [];
  const issues = [];
  const tripIds = new Map();
  for (const entry of snapshot.trips) {
    if (validId(entry?.id)) tripIds.set(entry.id, (tripIds.get(entry.id) || 0) + 1);
  }
  for (const entry of snapshot.trips) {
    const id = entry?.id;
    try {
      if (!validId(id) || tripIds.get(id) !== 1) throw new Error('Missing or duplicate trip ID.');
      const trip = entry.data;
      if (!trip || !Array.isArray(trip.members) || !Array.isArray(trip.memberUids) || !Array.isArray(entry.expenses)) throw new Error('Missing trip members or expense list.');
      if (trip.members.length > 10 || trip.memberUids.length > 10) throw new Error('More than ten participants; manual review required.');
      const memberIds = trip.members.map((member) => member?.id);
      if (memberIds.some((memberId) => !validId(memberId)) || new Set(memberIds).size !== memberIds.length) throw new Error('Invalid or duplicate member ID.');
      if (trip.memberUids.some((uid) => !validId(uid)) || new Set(trip.memberUids).size !== trip.memberUids.length
        || trip.memberUids.some((uid) => trip.members.filter((member) => member.uid === uid).length !== 1)) throw new Error('Active membership needs manual review.');
      const decision = review.verifiedOwners[id];
      if (!decision || !validId(decision.uid) || typeof decision.evidence !== 'string' || !decision.evidence.trim()
        || !trip.memberUids.includes(decision.uid)) throw new Error('A manually verified active owner and evidence are required.');
      const expenses = [];
      const expenseIds = new Set();
      for (const expense of entry.expenses) {
        if (!validId(expense?.id) || expenseIds.has(expense.id) || !expense.data || typeof expense.data !== 'object') throw new Error('Invalid or duplicate expense ID.');
        expenseIds.add(expense.id);
        const data = expense.data;
        if (data.deleted || data.type === 'settlement') continue;
        if (data.type !== 'expense') throw new Error(`Expense ${expense.id} has an unknown type.`);
        let encoded;
        try { encoded = encodeExpense(decodeExpense(data)); }
        catch (error) { throw new Error(`Expense ${expense.id}: ${error.message}`); }
        if (encoded.financialIds.some((memberId) => memberId && !memberIds.includes(memberId))) throw new Error(`Expense ${expense.id} references an unknown member.`);
        const { amountCents, financialVersion, financialIds, paidCents, splitValues, payerIndex } = encoded;
        if (data.financialVersion === 3) {
          const fields = { amountCents, financialVersion, financialIds, paidCents, splitValues, payerIndex };
          if (Object.keys(fields).some((key) => JSON.stringify(fields[key]) !== JSON.stringify(data[key]))
            || 'splits' in data || 'payerAmounts' in data) throw new Error(`Expense ${expense.id} has inconsistent financial data.`);
          continue;
        }
        expenses.push({ id: expense.id, fields: { amountCents, financialVersion, financialIds, paidCents, splitValues, payerIndex }, removeFields: ['splits', 'payerAmounts'] });
      }
      plans.push({ id, ownership: { ownerId: decision.uid, adminUids: [] }, expenses });
    } catch (error) {
      issues.push({ tripId: typeof id === 'string' ? id : null, reason: error.message });
    }
  }
  return { trips: plans, issues };
}
