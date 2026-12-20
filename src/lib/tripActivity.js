export const ACTIVITY_LABELS = {
  expense_added: 'Expense added',
  expense_updated: 'Expense edited',
  expense_deleted: 'Expense deleted',
  payment_recorded: 'Payment recorded',
  payment_confirmed: 'Payment confirmed',
  member_joined: 'Member joined',
  member_removed: 'Member removed',
  trip_updated: 'Trip details changed'
};

const TRIP_FIELDS = ['name', 'emoji', 'theme', 'cover', 'currency', 'startDate', 'endDate', 'budget', 'lat', 'lng', 'placeName', 'tag'];

export function loadActivityReadStatus(storage, uid) {
  const ids = JSON.parse(storage.getItem(`tripsplit-activity-seen-${uid}`) || '[]');
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string')) throw new Error('Invalid saved read status');
  return ids;
}

export function unreadActivity(activities, seen) {
  const seenIds = new Set(seen);
  return activities.filter((item) => !seenIds.has(`${item.trip.id}:${item.id}`));
}

export function saveActivityReadStatus(storage, uid, seen, activities) {
  const ids = [...new Set([...activities.map((item) => `${item.trip.id}:${item.id}`), ...seen])].slice(0, 1000);
  storage.setItem(`tripsplit-activity-seen-${uid}`, JSON.stringify(ids));
  return ids;
}

export function tripChangeTypes(before, changes) {
  const types = [];
  const normalize = (key, value) => value ?? (key === 'budget' || key === 'theme' ? 0 : '');
  if (TRIP_FIELDS.some((key) => key in changes && normalize(key, changes[key]) !== normalize(key, before[key]))
    || ('locations' in changes && JSON.stringify(changes.locations) !== JSON.stringify(before.locations ?? []))) types.push('trip_updated');
  if (changes.members) {
    const beforeIds = new Set(before.members.map((member) => member.id));
    const afterIds = new Set(changes.members.map((member) => member.id));
    if ([...afterIds].some((id) => !beforeIds.has(id))) types.push('member_joined');
    if ([...beforeIds].some((id) => !afterIds.has(id))) types.push('member_removed');
  }
  return types;
}
