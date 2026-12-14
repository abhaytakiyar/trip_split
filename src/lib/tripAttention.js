import { computeBalances } from './balances.js';
import { overlayExpenseDrafts } from './offlineExpenses.js';
import { confirmedSettlements } from './payments.js';
import { canManageTrip, tripIsReadOnly, tripRole } from './permissions.js';

export function balanceNoticeKey(currency, net) {
  return net > 0 ? `${currency}:${Math.round(net * 100)}` : null;
}

export function loadViewedBalances(storage, uid) {
  const viewed = JSON.parse(storage.getItem(`tripsplit-viewed-balances-${uid}`) || '{}');
  if (!viewed || Array.isArray(viewed) || typeof viewed !== 'object'
    || !Object.values(viewed).every((value) => typeof value === 'string')) {
    throw new Error('Invalid saved balance read status');
  }
  return viewed;
}

export function saveViewedBalance(storage, uid, viewed, tripId, key) {
  const updated = { ...viewed, [tripId]: key };
  storage.setItem(`tripsplit-viewed-balances-${uid}`, JSON.stringify(updated));
  return updated;
}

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
