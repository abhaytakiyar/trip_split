import {
  collection, doc, getDoc, getDocs, getDocsFromServer, setDoc, updateDoc, onSnapshot, orderBy, query,
  serverTimestamp, where, runTransaction, arrayUnion, writeBatch, limit, deleteField, GeoPoint
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import { canManageTrip, checkMemberLimit, tripIsReadOnly, tripRole } from './permissions';
import { autoEndDateUpdate, splitwiseDateUpdates } from './tripDates';
import { enqueueExpenseDrafts, expenseSnapshot, listExpenseDrafts, sameExpense } from './offlineExpenses';
import { normalizeProfile } from './profile';
import { amountInCents } from './payments';
import { expenseSettlementProgress } from './balances';
import { todayISO } from './format';
import { decodeExpense, encodeExpense } from './financialProof';
import { tripChangeTypes } from './tripActivity';
import { reassignGuestTransaction } from './guestReassignment';
import { applyJoinRequestMember } from './joinRequest';
import { tripLocations, validateLocation } from '../explore/geo';
import { encodeTripLocations } from './firestoreLocations';
import { validateItineraryDay } from '../explore/itinerary';

export const uid8 = () => Math.random().toString(36).slice(2, 10);

function makeCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
}
function makeShortCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => alphabet[byte % alphabet.length]).join('');
}

export function meAsMember(user) {
  return {
    id: uid8(),
    name: user.displayName || user.email?.split('@')[0] || 'Me',
    uid: user.uid,
    photo: user.photoURL || null,
    upi: user.upi || ''
  };
}

export function watchMyTrips(uid, cb, onError) {
  const q = query(collection(db, 'trips'), where('memberUids', 'array-contains', uid));
  return onSnapshot(q, (snap) => {
    const trips = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((t) => !t.deleted);
    trips.sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
    cb(trips);
  }, (e) => { console.error(e); if (onError) onError(e); else cb([]); });
}

export function watchTrip(tripId, cb, onErr) {
  return onSnapshot(doc(db, 'trips', tripId), (d) => cb(d.exists() ? { id: d.id, ...d.data() } : null), onErr);
}

export function watchAccountProfile(uid, onChange, onError) {
  return onSnapshot(doc(db, 'users', uid), (snapshot) => onChange(snapshot.exists() ? snapshot.data() : null), onError);
}

export async function updateTripProfileOverride(tripId, uid, override) {
  if (auth.currentUser?.uid !== uid) throw new Error('Sign in as the account being edited.');
  const ref = doc(db, 'trips', tripId);
  await runTransaction(db, async (tx) => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists()) throw new Error('Trip not found');
    const trip = snapshot.data();
    if (trip.deleted || !trip.memberUids.includes(uid)) throw new Error('You are not a member of this trip');
    const index = trip.members.findIndex((member) => member.uid === uid);
    if (index < 0) throw new Error('Your member record is missing.');
    const members = [...trip.members];
    members[index] = override
      ? { ...members[index], profileImageOverride: override }
      : { ...members[index], profileImageOverride: null };
    tx.update(ref, { members, profileMemberIndex: index, profileUpdateId: makeCode() });
  });
}

export async function updateAccountProfile(uid, changes) {
  if (auth.currentUser?.uid !== uid) throw new Error('Sign in as the account being edited.');
  const profile = normalizeProfile(changes);
  await setDoc(doc(db, 'users', uid), profile);
  let trips;
  try {
    trips = await getDocs(query(collection(db, 'trips'), where('memberUids', 'array-contains', uid)));
  } catch (error) {
    throw new Error(`Profile saved, but trips could not be updated: ${error.message}. Retry saving when connected.`);
  }
  const failures = [];
  for (const entry of trips.docs) {
    try {
      await runTransaction(db, async (tx) => {
        const snapshot = await tx.get(entry.ref);
        const trip = snapshot.data();
        if (!trip || trip.deleted || !trip.memberUids.includes(uid)) return;
        const index = trip.members.findIndex((member) => member.uid === uid);
        if (index < 0) throw new Error('Your member record is missing.');
        const members = [...trip.members];
        members[index] = {
          ...members[index],
          name: profile.name,
          upi: profile.upi,
          photo: members[index].profileImageOverride ? members[index].photo : profile.photo
        };
        if (['name', 'upi', 'photo'].every((key) => members[index][key] === trip.members[index][key])) return;
        tx.update(entry.ref, { members, profileMemberIndex: index, profileUpdateId: makeCode() });
      });
    } catch (error) {
      failures.push(`${entry.id}: ${error.message}`);
    }
  }
  if (failures.length) throw new Error(`Profile saved, but ${failures.length} trip(s) could not be updated. Retry saving. Details: ${failures.join('; ')}`);
}

export function watchExpenses(tripId, cb, onError) {
  const q = query(collection(db, 'trips', tripId, 'expenses'), orderBy('date', 'desc'));
  return onSnapshot(q, (snap) => {
    let expenses;
    try { expenses = snap.docs.filter((entry) => !entry.data().deleted).map((entry) => ({ id: entry.id, ...decodeExpense(entry.data()) })); }
    catch (error) { onError(error); return; }
    cb(expenses);
  }, onError);
}
export function watchItinerary(tripId, cb, onError) {
  return onSnapshot(collection(db, 'trips', tripId, 'itinerary'), (snapshot) => {
    let days;
    try { days = Object.fromEntries(snapshot.docs.map((entry) => [entry.id, decodeItineraryStops(entry.id, entry.data().stops)])); }
    catch (error) { onError(error); return; }
    cb(days);
  }, onError);
}
function decodeItineraryStops(date, stored) {
  if (!Array.isArray(stored)) throw new Error('Invalid stored itinerary.');
  const stops = stored.map((item) => ({ lat: item.point?.latitude, lng: item.point?.longitude, placeName: item.placeName }));
  validateItineraryDay(date, stops);
  return stops;
}
export async function updateItineraryDay(tripId, date, before, stops) {
  validateItineraryDay(date, stops);
  const ref = doc(db, 'trips', tripId, 'itinerary', date);
  await runTransaction(db, async (tx) => {
    const snapshot = await tx.get(ref);
    const current = snapshot.exists() ? decodeItineraryStops(date, snapshot.data().stops) : [];
    if (JSON.stringify(current) !== JSON.stringify(before)) throw new Error('This day changed. Review the latest itinerary and try again.');
    tx.set(ref, { stops: stops.map((place) => ({ point: new GeoPoint(place.lat, place.lng), placeName: place.placeName })) });
  });
}
export function watchPayments(tripId, cb, onError) {
  return onSnapshot(collection(db, 'trips', tripId, 'payments'), (snapshot) => cb(snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }))), onError);
}
const activityCol = (tripId) => collection(db, 'trips', tripId, 'activity');
const activityData = (type) => ({ type, actorUid: auth.currentUser.uid, createdAt: serverTimestamp() });
const addActivity = (writer, tripId, type) => writer.set(doc(activityCol(tripId)), activityData(type));
export function watchTripActivity(tripId, cb, onError) {
  return onSnapshot(query(activityCol(tripId), orderBy('createdAt', 'desc'), limit(50)),
    (snapshot) => cb(snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }))), onError);
}
export async function recordPayment(trip, user, debt) {
  const fromIndex = trip.members.findIndex((member) => member.id === debt.from && member.uid === user.uid);
  const toIndex = trip.members.findIndex((member) => member.id === debt.to);
  const recipient = trip.members[toIndex];
  const amountCents = amountInCents(debt.amount);
  if (fromIndex < 0 || !recipient?.uid || !trip.memberUids.includes(recipient.uid) || recipient.uid === user.uid) {
    throw new Error('Both payer and recipient must be active trip members.');
  }
  if (amountCents === null || amountCents <= 0 || amountCents >= 10000000000) throw new Error('Enter a valid payment amount.');
  const batch = writeBatch(db);
  batch.set(doc(collection(db, 'trips', trip.id, 'payments')), {
    paidBy: debt.from, to: debt.to, payerUid: user.uid, recipientUid: recipient.uid, fromIndex, toIndex,
    amountCents, amount: amountCents / 100, date: todayISO(), status: 'pending', createdAt: serverTimestamp()
  });
  addActivity(batch, trip.id, 'payment_recorded');
  await batch.commit();
}
export async function recordExpenseSettlement(trip, expense, user, debt) {
  if (!trip?.id || !expense?.id || !user?.uid) throw new Error('Trip, expense and account are required.');
  if (auth.currentUser?.uid !== user.uid) throw new Error('Sign in before recording an expense settlement.');
  const amountCents = amountInCents(debt.amount);
  if (amountCents === null || amountCents <= 0) throw new Error('Enter a valid partial settlement amount.');
  const transactionId = debt.idempotencyKey || doc(collection(db, 'trips', trip.id, 'payments')).id;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(transactionId)) throw new Error('Invalid settlement request ID.');
  const tripRef = doc(db, 'trips', trip.id);
  const expenseRef = doc(db, 'trips', trip.id, 'expenses', expense.id);
  const paymentRef = doc(db, 'trips', trip.id, 'payments', transactionId);
  const existingPayments = await getDocsFromServer(query(
    collection(db, 'trips', trip.id, 'payments'),
    where('expenseId', '==', expense.id)
  ));
  if (existingPayments.size > 497) throw new Error('This expense has too many settlement requests to safely process.');
  const paymentRefs = existingPayments.docs.map((entry) => entry.ref);

  return runTransaction(db, async (tx) => {
    const [tripSnap, expenseSnap, existingSnap, ...paymentSnaps] = await Promise.all([
      tx.get(tripRef), tx.get(expenseRef), tx.get(paymentRef), ...paymentRefs.map((ref) => tx.get(ref))
    ]);
    if (existingSnap.exists()) {
      const existing = existingSnap.data();
      if (existing.expenseId === expense.id && existing.payerUid === user.uid && existing.amountCents === amountCents
        && existing.paidBy === debt.from && existing.to === debt.to) return transactionId;
      throw new Error('This settlement request ID is already in use.');
    }
    if (!tripSnap.exists() || !expenseSnap.exists()) throw new Error('Trip or expense no longer exists.');
    const currentTrip = tripSnap.data();
    const currentExpense = { id: expense.id, ...decodeExpense(expenseSnap.data()) };
    if (currentTrip.deleted || !currentTrip.memberUids?.includes(user.uid)) throw new Error('Only active trip members can settle expenses.');
    if (currentExpense.deleted || currentExpense.type !== 'expense') throw new Error('This expense is no longer available.');
    const payerIndex = currentTrip.members.findIndex((member) => member.id === debt.from && member.uid === user.uid);
    const receiverIndex = currentTrip.members.findIndex((member) => member.id === debt.to);
    const receiver = currentTrip.members[receiverIndex];
    if (payerIndex < 0 || !receiver?.uid || receiver.uid === user.uid || !currentTrip.memberUids.includes(receiver.uid)) {
      throw new Error('Choose an active member other than yourself.');
    }
    const currentPayments = paymentSnaps.filter((snapshot) => snapshot.exists())
      .map((snapshot) => ({ id: snapshot.id, ...snapshot.data() }));
    const progress = expenseSettlementProgress(currentTrip.members, currentExpense, currentPayments);
    const outstanding = progress?.availableDebts.find((item) => item.from === debt.from && item.to === debt.to);
    if (!outstanding || amountCents > amountInCents(outstanding.amount)) {
      throw new Error('The amount exceeds what is still owed for this expense.');
    }
    tx.set(paymentRef, {
      kind: 'expense_settlement',
      expenseId: expense.id,
      transactionId,
      idempotencyKey: transactionId,
      paidBy: debt.from,
      to: debt.to,
      payerUid: user.uid,
      recipientUid: receiver.uid,
      fromIndex: payerIndex,
      toIndex: receiverIndex,
      amountCents,
      amount: amountCents / 100,
      date: todayISO(),
      status: 'pending',
      createdAt: serverTimestamp()
    });
    addActivity(tx, trip.id, 'payment_recorded');
    return transactionId;
  });
}
export async function reviewPayment(tripId, paymentId, uid, confirmed) {
  if (auth.currentUser?.uid !== uid) throw new Error('Sign in before reviewing a payment.');
  const batch = writeBatch(db);
  batch.update(doc(db, 'trips', tripId, 'payments', paymentId), {
    status: confirmed ? 'confirmed' : 'rejected', reviewedBy: uid, reviewedAt: serverTimestamp()
  });
  if (confirmed) addActivity(batch, tripId, 'payment_confirmed');
  await batch.commit();
}

export async function withdrawPayment(tripId, paymentId, uid) {
  if (auth.currentUser?.uid !== uid) throw new Error('Sign in before withdrawing a payment request.');
  await updateDoc(doc(db, 'trips', tripId, 'payments', paymentId), {
    status: 'withdrawn', withdrawnBy: uid, withdrawnAt: serverTimestamp()
  });
}

export async function reversePayment(tripId, paymentId, uid, reason = '') {
  if (auth.currentUser?.uid !== uid) throw new Error('Sign in before reversing a payment.');
  await updateDoc(doc(db, 'trips', tripId, 'payments', paymentId), {
    status: 'reversed',
    reversedAt: serverTimestamp(),
    reversedBy: uid,
    reverseReason: String(reason).slice(0, 200)
  });
}

export async function createTrip(user, data, extraNames = []) {
  validateLocation(data);
  if (data.locations?.length) throw new Error('Add places after creating your trip.');
  const me = meAsMember(user);
  const members = [me, ...extraNames.filter(Boolean).map((name) => ({ id: uid8(), name, uid: null, photo: null, upi: '' }))];
  checkMemberLimit(members.length);
  const tripRef = doc(collection(db, 'trips'));
  const code = makeCode();
  const shortCode = makeShortCode();
  const codeRef = doc(db, 'joinCodes', code);
  const shortRef = doc(db, 'shortCodes', shortCode);
  await runTransaction(db, async (tx) => {
    const existing = await tx.get(codeRef);
    const existingShort = await tx.get(shortRef);
    if (existing.exists() || existingShort.exists()) throw new Error('Trip code already exists. Please try again.');
    tx.set(tripRef, {
      ...encodeTripLocations(data),
      joinCode: code,
      shortCode,
      createdBy: user.uid,
      ownerId: user.uid,
      adminUids: [],
      createdAt: serverTimestamp(),
      memberUids: [user.uid],
      members
    });
    tx.set(codeRef, { tripId: tripRef.id, createdBy: user.uid });
    tx.set(shortRef, { tripId: tripRef.id, createdBy: user.uid });
  });
  return tripRef.id;
}

export async function updateTrip(tripId, data) {
  validateLocation(data);
  const ref = doc(db, 'trips', tripId);
  await runTransaction(db, async (tx) => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists()) throw new Error('Trip not found');
    tx.update(ref, encodeTripLocations(data));
    const before = snapshot.data();
    if ('locations' in before) before.locations = tripLocations(before);
    if (!data.deleted) tripChangeTypes(before, data).forEach((type) => addActivity(tx, tripId, type));
  });
}
export const deleteTrip = (tripId) => updateTrip(tripId, {
  deleted: true, deletedAt: serverTimestamp(), deletedBy: auth.currentUser.uid
});

export async function lookupCode(code) {
  code = code.trim().toUpperCase();
  let tripId;
  if (/^[A-F0-9]{32}$/.test(code)) {
    const snap = await getDoc(doc(db, 'joinCodes', code));
    if (!snap.exists()) return null;
    tripId = snap.data().tripId;
  } else if (/^[A-HJ-NP-Z2-9]{6}$/.test(code)) {
    const snap = await getDoc(doc(db, 'shortCodes', code));
    if (!snap.exists()) return null;
    tripId = snap.data().tripId;
  } else {
    throw new Error('This invite is invalid or expired.');
  }
  await setDoc(doc(db, 'joinSessions', auth.currentUser.uid), { tripId, code });
  const t = await getDoc(doc(db, 'trips', tripId));
  return t.exists() && !t.data().deleted ? { id: t.id, ...t.data() } : null;
}

export async function ensureInvite(trip) {
  const code = makeCode();
  const shortCode = makeShortCode();
  const ref = doc(db, 'trips', trip.id);
  return runTransaction(db, async (tx) => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists()) throw new Error('Trip not found');
    const current = snapshot.data();
    const role = tripRole(current, auth.currentUser.uid);
    if (!role) throw new Error('You no longer have access to this trip.');
    const needsLink = !/^[A-F0-9]{32}$/.test(current.joinCode || '');
    const needsShort = !/^[A-HJ-NP-Z2-9]{6}$/.test(current.shortCode || '');
    if (!needsLink && !needsShort) return { ...trip, joinCode: current.joinCode, shortCode: current.shortCode };
    if (!canManageTrip(role)) throw new Error('Ask the trip owner or an admin for a new invite link.');
    if (needsShort && (await tx.get(doc(db, 'shortCodes', shortCode))).exists()) throw new Error('Invite code collision. Please try again.');
    const updates = {};
    if (needsLink) {
      tx.set(doc(db, 'joinCodes', code), { tripId: trip.id, createdBy: auth.currentUser.uid });
      updates.joinCode = code;
    }
    if (needsShort) {
      tx.set(doc(db, 'shortCodes', shortCode), { tripId: trip.id, createdBy: auth.currentUser.uid });
      updates.shortCode = shortCode;
    }
    tx.update(ref, updates);
    return { ...trip, joinCode: updates.joinCode || current.joinCode, shortCode: updates.shortCode || current.shortCode };
  });
}

export async function requestJoin(code, user, claimName) {
  code = code.trim().toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) throw new Error('Enter a valid six-character invite code.');
  const match = await getDoc(doc(db, 'shortCodes', code));
  if (!match.exists()) throw new Error('Invite code not found.');
  const name = (user.displayName || user.email?.split('@')[0] || '').trim().slice(0, 80) || 'Traveller';
  await setDoc(doc(db, 'trips', match.data().tripId, 'joinRequests', user.uid), {
    createdBy: user.uid, name, photo: user.photoURL || null,
    claimName: claimName.trim(), code, status: 'pending', createdAt: serverTimestamp()
  });
  return match.data().tripId;
}

export function watchJoinRequest(tripId, uid, onChange, onError) {
  return onSnapshot(doc(db, 'trips', tripId, 'joinRequests', uid), (snapshot) => onChange(snapshot.data()?.status), onError);
}

export function watchJoinRequests(tripId, onChange, onError) {
  const requests = query(collection(db, 'trips', tripId, 'joinRequests'), where('status', '==', 'pending'));
  return onSnapshot(requests, (snapshot) => onChange(snapshot.docs.map((entry) => ({ uid: entry.id, ...entry.data() }))), onError);
}

export async function reviewJoinRequest(tripId, requestUid, approve, guestId) {
  const tripRef = doc(db, 'trips', tripId);
  const requestRef = doc(db, 'trips', tripId, 'joinRequests', requestUid);
  if (!approve) {
    await updateDoc(requestRef, { status: 'rejected', reviewedBy: auth.currentUser.uid, reviewedAt: serverTimestamp() });
    return;
  }
  await runTransaction(db, async (tx) => {
    const tripSnap = await tx.get(tripRef);
    const requestSnap = await tx.get(requestRef);
    if (!tripSnap.exists() || !requestSnap.exists()) throw new Error('This request is no longer available.');
    const trip = tripSnap.data();
    const request = requestSnap.data();
    if (!canManageTrip(tripRole(trip, auth.currentUser.uid))) throw new Error('Only the owner or an admin can approve requests.');
    if (request.status !== 'pending' || request.code !== trip.shortCode) throw new Error('This request has expired.');
    if (trip.memberUids.includes(requestUid)) throw new Error('This person is already a member.');
    checkMemberLimit(trip.memberUids.length + 1);
    const joined = applyJoinRequestMember(trip.members, requestUid, request, guestId);
    if (joined.added) checkMemberLimit(joined.members.length);
    const { members, index } = joined;
    tx.update(tripRef, { members, memberUids: [...trip.memberUids, requestUid], joinMemberIndex: index, approvedRequestUid: requestUid });
    tx.update(requestRef, { status: 'approved', reviewedBy: auth.currentUser.uid, reviewedAt: serverTimestamp() });
    addActivity(tx, tripId, 'member_joined');
  });
}

/** Join a trip, optionally claiming an existing placeholder member (a friend added by name). */
export async function joinTrip(tripId, user, claimMemberId) {
  const ref = doc(db, 'trips', tripId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Trip not found');
    const t = snap.data();
    if (t.deleted) throw new Error('Trip not found');
    if (t.memberUids.includes(user.uid)) return;
    let members = [...t.members];
    checkMemberLimit(members.length);
    checkMemberLimit(t.memberUids.length + 1);
    let idx = members.findIndex((m) => m.uid === user.uid);
    if (idx < 0 && claimMemberId) {
      idx = members.findIndex((m) => m.id === claimMemberId && !m.uid);
      if (idx < 0) throw new Error('That guest was already claimed. Choose another participant.');
      members[idx] = { ...members[idx], uid: user.uid, photo: members[idx].photo || user.photoURL || null };
    } else if (idx < 0) {
      checkMemberLimit(members.length + 1);
      idx = members.length;
      members.push({ ...meAsMember(user), id: user.uid });
    }
    tx.update(ref, { members, memberUids: [...t.memberUids, user.uid], joinMemberIndex: idx });
    addActivity(tx, tripId, 'member_joined');
  });
}

const expCol = (tripId) => collection(db, 'trips', tripId, 'expenses');

function draftUser() {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in before saving an expense.');
  return uid;
}

export async function addExpense(tripId, data) {
  const uid = draftUser();
  encodeExpense(data);
  await enqueueExpenseDrafts([{
    uid, tripId, expenseId: doc(expCol(tripId)).id, operationId: doc(expCol(tripId)).id,
    action: 'create', data, base: null
  }]);
  return { queued: true };
}

export async function updateExpense(tripId, id, data, original) {
  if (!original) throw new Error('Reopen the expense before editing it.');
  encodeExpense({ ...original, ...data });
  await enqueueExpenseDrafts([{
    uid: draftUser(), tripId, expenseId: id, operationId: doc(expCol(tripId)).id,
    action: 'update', data, base: expenseSnapshot(original)
  }]);
  return { queued: true };
}

export async function deleteExpense(tripId, id, original) {
  if (!original) throw new Error('Reopen the expense before deleting it.');
  await enqueueExpenseDrafts([{
    uid: draftUser(), tripId, expenseId: id, operationId: doc(expCol(tripId)).id,
    action: 'delete', data: null, base: expenseSnapshot(original)
  }]);
  return { queued: true };
}

export async function syncExpenseDraft(op) {
  if (draftUser() !== op.uid) throw new Error('Sign in as the account that saved this expense.');
  const ref = doc(db, 'trips', op.tripId, 'expenses', op.expenseId);
  const tripRef = doc(db, 'trips', op.tripId);
  let autoEndUpdate = null;
  const tripSnapshot = await getDoc(tripRef);
  if (tripSnapshot.exists()) {
    const trip = tripSnapshot.data();
    if (trip.endDateAuto === true || !trip.endDate) {
      const expenseDocs = await getDocsFromServer(collection(db, 'trips', op.tripId, 'expenses'));
      const expenses = expenseDocs.docs
        .filter((entry) => !entry.data().deleted)
        .map((entry) => ({ id: entry.id, ...decodeExpense(entry.data()) }));
      if (op.action === 'create') expenses.push({ ...op.data, id: op.expenseId });
      if (op.action === 'update') {
        const index = expenses.findIndex((expense) => expense.id === op.expenseId);
        if (index >= 0) expenses[index] = { ...expenses[index], ...op.data };
      }
      if (op.action === 'delete') {
        const index = expenses.findIndex((expense) => expense.id === op.expenseId);
        if (index >= 0) expenses[index] = { ...expenses[index], deleted: true };
      }
      autoEndUpdate = autoEndDateUpdate({ ...trip, endDateAuto: true }, expenses);
    }
  }
  return runTransaction(db, async (tx) => {
    const tripSnapshot = await tx.get(tripRef);
    const snapshot = await tx.get(ref);
    const current = snapshot.exists() ? decodeExpense(snapshot.data()) : null;
    if (op.action === 'create') {
      if (current?.clientDraftId === op.operationId) return { status: 'synced' };
      if (current) return { status: 'conflict', current: expenseSnapshot(current) };
      tx.set(ref, encodeExpense({ ...op.data, clientDraftId: op.operationId, createdAt: serverTimestamp() }));
    } else {
      if (current?.lastDraftId === op.operationId) return { status: 'synced' };
      if (!current || current.deleted || !sameExpense(current, op.base)) {
        return { status: 'conflict', current: expenseSnapshot(current) };
      }
      if (op.action === 'delete') tx.update(ref, { deleted: true, deletedAt: serverTimestamp(), deletedBy: op.uid, lastDraftId: op.operationId });
      else if (op.action === 'update') tx.set(ref, encodeExpense({ ...current, ...op.data, lastDraftId: op.operationId }));
      else throw new Error('Unknown expense draft action.');
    }
    if (autoEndUpdate) tx.update(tripRef, { ...autoEndUpdate, endDateAuto: true });
    addActivity(tx, op.tripId, { create: 'expense_added', update: 'expense_updated', delete: 'expense_deleted' }[op.action]);
    return { status: 'synced' };
  });
}

export async function changeTripAccess(tripId, action, targetUid) {
  const ref = doc(db, 'trips', tripId);
  const code = action === 'remove' || action === 'leave' ? makeCode() : null;
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Trip not found');
    const trip = snap.data();
    if (!trip.memberUids.includes(targetUid)) throw new Error('Member is no longer active');
    const admins = trip.adminUids || [];
    if (action === 'promote') tx.update(ref, { adminUids: [...new Set([...admins, targetUid])] });
    else if (action === 'demote') tx.update(ref, { adminUids: admins.filter((uid) => uid !== targetUid) });
    else if (action === 'transfer') tx.update(ref, {
      ownerId: targetUid, adminUids: [...new Set([...admins.filter((uid) => uid !== targetUid), trip.ownerId])]
    });
    else if (action === 'remove' || action === 'leave') {
      tx.set(doc(db, 'joinCodes', code), { tripId, createdBy: auth.currentUser.uid });
      tx.update(ref, {
        memberUids: trip.memberUids.filter((uid) => uid !== targetUid),
        adminUids: admins.filter((uid) => uid !== targetUid),
        joinCode: code
      });
      addActivity(tx, tripId, 'member_removed');
    }
    else throw new Error('Unknown membership action');
  });
}

export async function reassignGuestTransactions(tripId, sourceId, targetId) {
  const uid = draftUser();
  if (!navigator.locks) throw new Error('This browser cannot safely coordinate expense drafts.');
  return navigator.locks.request(`tripsplit-expense-sync-${uid}`, async () => {
    if ((await listExpenseDrafts(uid)).some((draft) => draft.tripId === tripId)) {
      throw new Error('Sync or review your expense drafts for this trip before reassigning.');
    }
    const ref = doc(db, 'trips', tripId);
    const operationId = makeCode();
    await runTransaction(db, async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists()) throw new Error('Trip not found.');
      const trip = snapshot.data();
      if (!canManageTrip(tripRole(trip, uid)) || tripIsReadOnly(trip)) throw new Error('Only an owner or admin of an editable trip can reassign transactions.');
      if (trip.guestTransfer && trip.guestTransfer.startedAt.toMillis() + 180000 > Date.now()) {
        throw new Error('Another reassignment is in progress. Try again shortly.');
      }
      const sourceIndex = trip.members.findIndex((member) => member.id === sourceId && !member.uid);
      const targetIndex = trip.members.findIndex((member) => member.id === targetId && member.uid && trip.memberUids.includes(member.uid));
      if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) throw new Error('Choose an unclaimed guest and an active member.');
      tx.update(ref, { guestTransfer: { id: operationId, by: uid, startedAt: serverTimestamp(),
        sourceIndex, targetIndex, sourceId, targetId } });
    });

    try {
      const [expenseSnapshot, paymentSnapshot] = await Promise.all([
        getDocsFromServer(expCol(tripId)), getDocsFromServer(collection(db, 'trips', tripId, 'payments'))
      ]);
      if (paymentSnapshot.docs.some((entry) => entry.data().paidBy === sourceId || entry.data().to === sourceId)) {
        throw new Error('A payment references this guest and needs manual review before reassignment.');
      }
      const refs = expenseSnapshot.docs.filter((entry) => {
        const data = entry.data();
        return !data.deleted && Boolean(reassignGuestTransaction(decodeExpense(data), sourceId, targetId));
      }).map((entry) => entry.ref);
      if (refs.length > 450) throw new Error('This trip has more than 450 affected transactions. Reassignment was not applied.');
      await runTransaction(db, async (tx) => {
        const tripSnapshot = await tx.get(ref);
        if (tripSnapshot.data()?.guestTransfer?.id !== operationId) throw new Error('The reassignment lock expired or changed. Please retry.');
        const snapshots = await Promise.all(refs.map((expenseRef) => tx.get(expenseRef)));
        for (const snapshot of snapshots) {
          if (!snapshot.exists()) throw new Error('A transaction changed during reassignment. Please retry.');
          const updated = reassignGuestTransaction(decodeExpense(snapshot.data()), sourceId, targetId);
          if (!updated) throw new Error('A transaction changed during reassignment. Please retry.');
          if (updated.type === 'settlement') tx.update(snapshot.ref, { paidBy: updated.paidBy, to: updated.to });
          else tx.set(snapshot.ref, encodeExpense(updated));
        }
        tx.update(ref, { guestTransfer: deleteField() });
        if (refs.length) addActivity(tx, tripId, 'expense_updated');
      });
      return refs.length;
    } catch (error) {
      try {
        await runTransaction(db, async (tx) => {
          const snapshot = await tx.get(ref);
          if (snapshot.data()?.guestTransfer?.id === operationId) tx.update(ref, { guestTransfer: deleteField() });
        });
      } catch (releaseError) {
        throw new Error(`${error.message} The reassignment lock could not be cleared: ${releaseError.message}. It expires after three minutes.`);
      }
      throw error;
    }
  });
}

export async function addExpensesBulk(tripId, list, guests = [], options = {}) {
  if (Object.prototype.hasOwnProperty.call(options, 'splitwiseDateRange')) {
    if (list.length > 450) throw new Error('Import at most 450 Splitwise expenses');
    const tripRef = doc(db, 'trips', tripId);
    const expenseRefs = list.map(() => doc(expCol(tripId)));
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(tripRef);
      if (!snap.exists()) throw new Error('Trip not found');
      const trip = snap.data();
      checkMemberLimit(trip.members.length + guests.length);
      const uid = auth.currentUser?.uid;
      const updates = splitwiseDateUpdates(trip, options.splitwiseDateRange, uid);
      if (Object.keys(updates).length) updates.endDateAuto = false;
      if (guests.length) {
        if (!canManageTrip(tripRole(trip, uid))) throw new Error('Only trip owners and admins can add guests');
        updates.members = arrayUnion(...guests);
      }
      if (Object.keys(updates).length) tx.update(tripRef, updates);
      list.forEach((expense, index) => tx.set(expenseRefs[index], encodeExpense({ ...expense, createdAt: serverTimestamp() })));
      if (list.length) addActivity(tx, tripId, 'expense_added');
      if (guests.length) addActivity(tx, tripId, 'member_joined');
      if (updates.startDate || updates.endDate) addActivity(tx, tripId, 'trip_updated');
    });
    return;
  }
  if (guests.length) throw new Error('Adding guests requires an online Splitwise import.');
  const uid = draftUser();
  list.forEach(encodeExpense);
  await enqueueExpenseDrafts(list.map((data) => ({
    uid, tripId, expenseId: doc(expCol(tripId)).id, operationId: doc(expCol(tripId)).id,
    action: 'create', data, base: null
  })));
  return { queued: true };
}
