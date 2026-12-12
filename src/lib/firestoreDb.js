import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, orderBy, query,
  serverTimestamp, updateDoc, where, writeBatch, runTransaction
} from 'firebase/firestore';
import { db } from '../firebase';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const uid8 = () => Math.random().toString(36).slice(2, 10);

function makeCode(len = 6) {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
}

export function meAsMember(user) {
  return {
    id: uid8(),
    name: user.displayName || user.email?.split('@')[0] || 'Me',
    uid: user.uid,
    photo: user.photoURL || null,
    upi: ''
  };
}

export function watchMyTrips(uid, cb) {
  const q = query(collection(db, 'trips'), where('memberUids', 'array-contains', uid));
  return onSnapshot(q, (snap) => {
    const trips = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    trips.sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
    cb(trips);
  }, (e) => { console.error(e); cb([]); });
}

export function watchTrip(tripId, cb, onErr) {
  return onSnapshot(doc(db, 'trips', tripId), (d) => cb(d.exists() ? { id: d.id, ...d.data() } : null), onErr);
}

export function watchExpenses(tripId, cb) {
  const q = query(collection(db, 'trips', tripId, 'expenses'), orderBy('date', 'desc'));
  return onSnapshot(q, (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => console.error(e));
}

export async function createTrip(user, data, extraNames = []) {
  const me = meAsMember(user);
  const members = [me, ...extraNames.filter(Boolean).map((name) => ({ id: uid8(), name, uid: null, photo: null, upi: '' }))];
  const tripRef = doc(collection(db, 'trips'));
  const code = makeCode();
  const batch = writeBatch(db);
  batch.set(tripRef, {
    ...data,
    joinCode: code,
    createdBy: user.uid,
    createdAt: serverTimestamp(),
    memberUids: [user.uid],
    members
  });
  batch.set(doc(db, 'joinCodes', code), { tripId: tripRef.id, createdBy: user.uid });
  await batch.commit();
  return tripRef.id;
}

export const updateTrip = (tripId, data) => updateDoc(doc(db, 'trips', tripId), data);

export async function deleteTrip(trip) {
  const snap = await getDocs(collection(db, 'trips', trip.id, 'expenses'));
  for (let i = 0; i < snap.docs.length; i += 450) {
    const batch = writeBatch(db);
    snap.docs.slice(i, i + 450).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  await deleteDoc(doc(db, 'trips', trip.id));
  if (trip.joinCode) await deleteDoc(doc(db, 'joinCodes', trip.joinCode)).catch(() => {});
}

export async function lookupCode(code) {
  const snap = await getDoc(doc(db, 'joinCodes', code.trim().toUpperCase()));
  if (!snap.exists()) return null;
  const t = await getDoc(doc(db, 'trips', snap.data().tripId));
  return t.exists() ? { id: t.id, ...t.data() } : null;
}

/** Join a trip, optionally claiming an existing placeholder member (a friend added by name). */
export async function joinTrip(tripId, user, claimMemberId) {
  const ref = doc(db, 'trips', tripId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Trip not found');
    const t = snap.data();
    if (t.memberUids.includes(user.uid)) return;
    let members = [...t.members];
    const idx = members.findIndex((m) => m.id === claimMemberId && !m.uid);
    if (idx >= 0) {
      members[idx] = { ...members[idx], uid: user.uid, photo: members[idx].photo || user.photoURL || null };
    } else {
      members.push(meAsMember(user));
    }
    tx.update(ref, { members, memberUids: [...t.memberUids, user.uid] });
  });
}

const expCol = (tripId) => collection(db, 'trips', tripId, 'expenses');

export const addExpense = (tripId, data) => addDoc(expCol(tripId), { ...data, createdAt: serverTimestamp() });
export const updateExpense = (tripId, id, data) => updateDoc(doc(db, 'trips', tripId, 'expenses', id), data);
export const deleteExpense = (tripId, id) => deleteDoc(doc(db, 'trips', tripId, 'expenses', id));

export async function addExpensesBulk(tripId, list) {
  // Firestore batches cap at 500 writes
  for (let i = 0; i < list.length; i += 450) {
    const batch = writeBatch(db);
    list.slice(i, i + 450).forEach((e) => batch.set(doc(expCol(tripId)), { ...e, createdAt: serverTimestamp() }));
    await batch.commit();
  }
}
