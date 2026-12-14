import { amountInCents, paymentsOf } from './payments.js';

function combineAmounts(values, sourceId, targetId) {
  const result = { ...values };
  if (!Object.prototype.hasOwnProperty.call(result, sourceId)) return result;
  const source = amountInCents(result[sourceId]);
  const target = amountInCents(result[targetId] ?? 0);
  if (source === null || target === null) throw new Error('A transaction has an invalid amount. Review it before reassignment.');
  result[targetId] = (source + target) / 100;
  delete result[sourceId];
  return result;
}

export function reassignGuestTransaction(transaction, sourceId, targetId) {
  if (!sourceId || !targetId || sourceId === targetId) throw new Error('Choose a guest and a different member.');
  if (transaction.deleted) return null;
  if (transaction.type === 'settlement') {
    if (transaction.paidBy !== sourceId && transaction.to !== sourceId) return null;
    return {
      ...transaction,
      paidBy: transaction.paidBy === sourceId ? targetId : transaction.paidBy,
      to: transaction.to === sourceId ? targetId : transaction.to
    };
  }
  if (transaction.type !== 'expense') throw new Error('An unsupported transaction needs review before reassignment.');
  const payers = paymentsOf(transaction);
  const splits = transaction.splits || {};
  if (!Object.prototype.hasOwnProperty.call(payers, sourceId)
    && !Object.prototype.hasOwnProperty.call(splits, sourceId)
    && transaction.paidBy !== sourceId) return null;

  const nextPayers = combineAmounts(payers, sourceId, targetId);
  const nextSplits = { ...splits };
  let splitType = transaction.splitType;
  if (Object.prototype.hasOwnProperty.call(nextSplits, sourceId)) {
    if (splitType === 'exact') {
      Object.assign(nextSplits, combineAmounts(nextSplits, sourceId, targetId));
      delete nextSplits[sourceId];
    } else if (splitType === 'equal' || splitType === 'shares') {
      const source = nextSplits[sourceId];
      const target = nextSplits[targetId] ?? 0;
      if (!Number.isSafeInteger(source) || source < 0 || !Number.isSafeInteger(target) || target < 0
        || (splitType === 'equal' && (source > 1 || target > 1))) {
        throw new Error('A transaction has invalid shares. Review it before reassignment.');
      }
      nextSplits[targetId] = source + target;
      delete nextSplits[sourceId];
      if (splitType === 'equal' && nextSplits[targetId] > 1) splitType = 'shares';
    } else throw new Error('A transaction has an unsupported split. Review it before reassignment.');
  }
  return {
    ...transaction,
    paidBy: transaction.paidBy === sourceId ? targetId : transaction.paidBy,
    payerAmounts: Object.keys(nextPayers).length > 1 ? nextPayers : null,
    splitType,
    splits: nextSplits
  };
}
