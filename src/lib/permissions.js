export const MAX_TRIP_MEMBERS = 10;

export function tripIsReadOnly(trip) {
  return Boolean(trip?.members?.length > MAX_TRIP_MEMBERS || trip?.memberUids?.length > MAX_TRIP_MEMBERS);
}

export function checkMemberLimit(count) {
  if (count > MAX_TRIP_MEMBERS) {
    throw new Error(`Trips can have at most ${MAX_TRIP_MEMBERS} participants, including guests.`);
  }
}

export function tripRole(trip, uid) {
  if (!trip?.memberUids?.includes(uid) || !trip.ownerId || trip.deleted) return null;
  if (trip.ownerId === uid) return 'owner';
  return (trip.adminUids || []).includes(uid) ? 'admin' : 'member';
}

export function canManageTrip(role) {
  return role === 'owner' || role === 'admin';
}

export function canEditTrip(user, trip) {
  return Boolean(user?.uid && tripRole(trip, user.uid) && canManageTrip(tripRole(trip, user.uid)));
}

export function canDeleteTrip(user, trip) {
  return Boolean(user?.uid && tripRole(trip, user.uid) === 'owner');
}

export function canManageMembers(user, trip) {
  return canEditTrip(user, trip);
}

export function canInviteMembers(user, trip) {
  return canManageMembers(user, trip);
}

export function canAddExpense(user, trip) {
  return Boolean(user?.uid && tripRole(trip, user.uid));
}

export function canEditExpense(role) {
  return canManageTrip(role) || role === 'member';
}

export function canDeleteExpense(role, expense, uid) {
  return canManageTrip(role) || (role === 'member' && Boolean(uid) && expense.createdBy === uid);
}

export function canDeleteExpenseWithObjects(user, expense, trip) {
  if (!user?.uid) return false;
  const role = tripRole(trip, user.uid);
  return canDeleteExpense(role, expense, user.uid);
}
