import { CATEGORIES } from './classifier.js';
import { money, prettyTime } from './format.js';

export function describeExpenseVersions(first, second, trip) {
  const memberNames = new Map();
  for (const member of trip?.members || []) {
    if (member.id && member.name) memberNames.set(member.id, member.name);
    if (member.uid && member.name) memberNames.set(member.uid, member.name);
  }
  const unknownNames = new Map();
  const memberName = (id) => {
    if (!id) return 'Not specified';
    if (memberNames.has(id)) return memberNames.get(id);
    if (!unknownNames.has(id)) unknownNames.set(id, `Unknown member ${unknownNames.size + 1}`);
    return unknownNames.get(id);
  };
  const amount = (value) => value == null ? 'Not specified'
    : trip?.currency ? money(Number(value), trip.currency) : `${value} (currency unavailable)`;
  const describe = (expense) => {
    if (!expense) return null;
    const contributions = Object.entries(expense.payerAmounts || {});
    const splits = Object.entries(expense.splits || {}).filter(([, value]) => Number(value) > 0);
    const splitType = expense.splitType || 'equal';
    return [
      ['Type', expense.type === 'settlement' ? 'Payment' : 'Expense'],
      ['Name', expense.title || 'Not specified'],
      ['Amount', amount(expense.amount)],
      ['Paid by', memberName(expense.paidBy)],
      ['Contributions', contributions.length ? contributions.map(([id, value]) => `${memberName(id)}: ${amount(value)}`).join(', ') : 'Not specified'],
      ['Paid to', memberName(expense.to)],
      ['Date', expense.date || 'Not specified'],
      ['Time', expense.time ? prettyTime(expense.time) : 'Not specified'],
      ['Category', CATEGORIES[expense.category]?.label || 'Not specified'],
      ['Place', expense.place ? expense.place.placeName || 'Unnamed place' : 'Not specified'],
      ['Split method', ({ equal: 'Equal', exact: 'Exact amounts', shares: 'Shares' })[splitType] || 'Not specified'],
      ['Split between', splits.length ? splits.map(([id, value]) => `${memberName(id)}${splitType === 'exact' ? `: ${amount(value)}` : splitType === 'shares' ? `: ${value} ${Number(value) === 1 ? 'share' : 'shares'}` : ''}`).join(', ') : 'Not specified'],
      ['Note', expense.note || 'None'],
      ['Personal', expense.personal ? 'Yes' : 'No'],
      ['Marked for review', expense.flagged ? 'Yes' : 'No'],
      ['Review reasons', expense.flagReasons?.length ? expense.flagReasons.join(', ') : 'None'],
      ['Deleted', expense.deleted ? 'Yes' : 'No'],
      ['Added by', memberName(expense.createdBy)]
    ];
  };
  return [describe(first), describe(second)];
}
