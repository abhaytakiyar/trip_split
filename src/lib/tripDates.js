import { canManageTrip, tripRole } from './permissions.js';

export function isoDate(value) {
  const text = value instanceof Date && !Number.isNaN(value.getTime())
    ? value.toISOString().slice(0, 10) : String(value ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text ? text : null;
}

export function effectiveEndDate(trip) {
  return isoDate(trip?.endDate) || isoDate(trip?.startDate) || '';
}

export function autoEndDateUpdate(trip, expenses) {
  if (!trip || trip.endDateAuto !== true) return null;
  const dates = expenses
    .filter((expense) => !expense.deleted && expense.type !== 'settlement')
    .map((expense) => isoDate(expense.date))
    .filter(Boolean);
  const endDate = dates.length ? dates.sort().at(-1) : (isoDate(trip.startDate) || '');
  return endDate && endDate !== trip.endDate ? { endDate } : null;
}

export function splitwiseDateUpdates(trip, range, uid) {
  const role = tripRole(trip, uid);
  if (!role) throw new Error('You are no longer an active trip member.');
  if (!isoDate(range?.startDate) || !isoDate(range?.endDate) || range.startDate > range.endDate) {
    throw new Error('Every transaction in the Splitwise file must have a valid date.');
  }
  const updates = {};
  if (range.startDate !== trip.startDate) updates.startDate = range.startDate;
  if (range.endDate !== trip.endDate) updates.endDate = range.endDate;
  updates.endDateAuto = false;
  if (Object.keys(updates).length && !canManageTrip(role)) {
    throw new Error('Only trip owners and admins can change trip dates to match the Splitwise file.');
  }
  return updates;
}
