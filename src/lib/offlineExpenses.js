const DB_NAME = 'tripsplit-expense-drafts-v1';
const STORE = 'operations';
const SIGNAL = 'tripsplit-expense-drafts-changed';
const FIELDS = [
  'type', 'title', 'amount', 'paidBy', 'payerAmounts', 'to', 'date', 'time', 'category',
  'splits', 'note', 'splitType', 'personal', 'flagged', 'flagReasons', 'deleted', 'createdBy', 'place'
];

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
  }
  return value;
}

export function expenseSnapshot(expense) {
  if (!expense) return null;
  return Object.fromEntries(FIELDS.map((field) => [field, expense[field] ?? null]));
}

export function sameExpense(first, second) {
  return JSON.stringify(stable(expenseSnapshot(first))) === JSON.stringify(stable(expenseSnapshot(second)));
}

export function showExpenseSyncBanner(online, operations, error) {
  return !online || Boolean(error) || operations.some((op) => op.status !== 'pending')
    || operations.some((op) => op.status === 'pending');
}

export function overlayExpenseDrafts(expenses, operations, tripId) {
  const result = new Map(expenses.map((expense) => [expense.id, expense]));
  const blocked = new Set();
  for (const op of operations) {
    if (op.tripId !== tripId) continue;
    if (op.status !== 'pending') blocked.add(op.expenseId);
    if (blocked.has(op.expenseId)) continue;
    if (op.action === 'create') result.set(op.expenseId, { ...op.data, id: op.expenseId, pendingSync: true });
    else if (op.action === 'delete') result.delete(op.expenseId);
    else if (result.has(op.expenseId)) {
      result.set(op.expenseId, { ...result.get(op.expenseId), ...op.data, pendingSync: true });
    }
  }
  return [...result.values()].sort((a, b) => {
    const dateOrder = (b.date || '').localeCompare(a.date || '');
    if (dateOrder) return dateOrder;
    return (b.time || '').localeCompare(a.time || '');
  });
}

let connection;
function openDb() {
  if (!connection) {
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'sequence', autoIncrement: true });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Expense draft storage is blocked by another tab.'));
    }).catch((error) => { connection = null; throw error; });
  }
  return connection;
}

function signal() {
  window.dispatchEvent(new Event(SIGNAL));
  try { localStorage.setItem(SIGNAL, `${Date.now()}-${Math.random()}`); }
  catch (error) { console.error('Could not notify other tabs about expense drafts:', error); }
}

export function subscribeExpenseDrafts(callback) {
  const storage = (event) => { if (event.key === SIGNAL) callback(); };
  window.addEventListener(SIGNAL, callback);
  window.addEventListener('storage', storage);
  return () => { window.removeEventListener(SIGNAL, callback); window.removeEventListener('storage', storage); };
}

export async function listExpenseDrafts(uid) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const request = tx.objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result.filter((op) => op.uid === uid));
    request.onerror = () => reject(request.error);
  });
}

export async function enqueueExpenseDrafts(operations) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    operations.forEach((op) => tx.objectStore(STORE).add({ ...op, status: 'pending' }));
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Could not save expense drafts.'));
  });
  signal();
}

export async function replaceExpenseDraft(op) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(op);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Could not update expense draft.'));
  });
  signal();
}

export async function deleteExpenseDraft(sequence) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(sequence);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Could not remove expense draft.'));
  });
  signal();
}
