import { computeBalances } from './balances.js';
import { overlayExpenseDrafts } from './offlineExpenses.js';
import { confirmedSettlements } from './payments.js';
import { canManageTrip, tripIsReadOnly, tripRole } from './permissions.js';

export function tripAttention({ trip, uid, expenses, payments, requests, drafts }) {
  const tripDrafts = drafts.filter((draft) => draft.tripId === trip.id);
  const visibleExpenses = expenses && overlayExpenseDrafts(expenses, drafts, trip.id);
  const member = trip.members.find((item) => item.uid === uid);
  const canManage = !tripIsReadOnly(trip) && canManageTrip(tripRole(trip, uid));
  const net = visibleExpenses && payments && member
    ? computeBalances(trip.members, [...visibleExpenses, ...confirmedSettlements(payments)]).net[member.id]
    : null;

  return {
    requests: canManage && requests ? requests.length : 0,
    payments: !tripIsReadOnly(trip) && payments
      ? payments.filter((payment) => payment.status === 'pending' && payment.recipientUid === uid).length : 0,
    sync: tripDrafts.filter((draft) => draft.status === 'pending').length,
    syncReview: tripDrafts.filter((draft) => draft.status !== 'pending').length,
    flagged: visibleExpenses ? visibleExpenses.filter((expense) => expense.flagged).length : 0,
    net: net !== null && Math.abs(net) >= 0.01 ? net : null
  };
}
