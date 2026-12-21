import { strict as assert } from 'node:assert';
import { after, test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, deleteDoc, doc, GeoPoint, getDoc, getFirestore, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { decodeExpense, encodeExpense } from '../src/lib/financialProof.js';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Run only with the Firestore and Auth emulators.');
const app = initializeApp({ projectId: 'demo-tripsplit-rules', apiKey: 'emulator' });
const auth = getAuth(app);
connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
const db = getFirestore(app);
const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
connectFirestoreEmulator(db, host, Number(port));
after(() => deleteApp(app));

test('financial validation enforces member IDs, cents, payer totals and exact splits at ten participants', async () => {
  const { user } = await createUserWithEmailAndPassword(auth, 'financial-owner@example.test', 'test-password');
  const tripId = 'financial-test';
  const code = 'ABCDEFABCDEFABCDEFABCDEFABCDEFAB';
  const members = Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, uid: i === 0 ? user.uid : null, name: `Member ${i}`, photo: null, upi: '' }));
  const setup = writeBatch(db);
  setup.set(doc(db, 'trips', tripId), { createdBy: user.uid, ownerId: user.uid, adminUids: [], memberUids: [user.uid], members, joinCode: code, shortCode: 'ABC23D' });
  setup.set(doc(db, 'joinCodes', code), { tripId, createdBy: user.uid });
  setup.set(doc(db, 'shortCodes', 'ABC23D'), { tripId, createdBy: user.uid });
  await setup.commit();
  const amounts = Object.fromEntries(members.map((member) => [member.id, 0.01]));
  const base = encodeExpense({ type: 'expense', createdBy: user.uid, createdAt: serverTimestamp(), amount: 0.1, paidBy: 'm0',
    payerAmounts: amounts, splitType: 'exact', splits: amounts, personal: false, title: 'Meal',
    date: '2026-12-13', flagged: true, flagReasons: ['Subscription'] });
  const ref = doc(db, 'trips', tripId, 'expenses', 'valid');
  await setDoc(ref, base);
  const place = { lat: 15.4, lng: 73.8, placeName: 'Goa' };
  await setDoc(doc(db, 'trips', tripId, 'expenses', 'with-place'), { ...base, place });
  await updateDoc(ref, { title: 'Updated with place', place });
  await setDoc(doc(db, 'trips', tripId, 'itinerary', '2026-12-13'), { stops: Array(20).fill({ point: new GeoPoint(15.4, 73.8), placeName: 'Goa' }) });
  await updateDoc(ref, { title: 'Updated' });
  await assert.rejects(updateDoc(ref, { amount: 0.11 }), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(db, 'trips', tripId, 'expenses', 'bad-split'), {
    ...base, splitValues: base.splitValues.map((value, i) => i === 0 ? 2 : value)
  }), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(db, 'trips', tripId, 'expenses', 'bad-payer'), {
    ...base, paidCents: base.paidCents.map((value, i) => i === 0 ? 2 : value)
  }), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(db, 'trips', tripId, 'expenses', 'foreign-id'), {
    ...base, paidBy: 'intruder'
  }), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(db, 'trips', tripId, 'expenses', 'fractional-cent'), {
    ...base, amount: 0.101
  }), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(db, 'trips', tripId, 'expenses', 'duplicate-id'), {
    ...base, financialIds: base.financialIds.map((id, i) => i === 1 ? 'm0' : id)
  }), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(db, 'trips', tripId, 'expenses', 'negative-share'), {
    ...base, splitValues: base.splitValues.map((value, i) => i === 0 ? -1 : value)
  }), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(db, 'trips', tripId, 'expenses', 'forged-legacy'), {
    ...base, splits: { m0: 0.1 }
  }), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(db, 'trips', tripId, 'expenses', 'invalid-title'), {
    ...base, title: { unexpected: 'object' }
  }), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(db, 'trips', tripId, 'expenses', 'invalid-flags'), {
    ...base, flagged: true, flagReasons: [{ unexpected: 'object' }]
  }), { code: 'permission-denied' });
  await assert.rejects(updateDoc(ref, { title: { unexpected: 'object' } }), { code: 'permission-denied' });
  await setDoc(doc(db, 'trips', tripId, 'expenses', 'equal'), encodeExpense({
    type: 'expense', createdBy: user.uid, createdAt: serverTimestamp(), amount: 1, paidBy: 'm0',
    splitType: 'equal', splits: { m0: 1, m1: 1 }, personal: false
  }));
});

test('a 450-expense bulk import can add a guest and refer to them atomically', async () => {
  const { user } = await createUserWithEmailAndPassword(auth, 'financial-bulk@example.test', 'test-password');
  const tripId = 'financial-bulk';
  const code = 'ABCDEFABCDEFABCDEFABCDEFABCDEFAC';
  const owner = { id: 'owner', uid: user.uid, name: 'Owner', photo: null, upi: '' };
  const guest = { id: 'guest', uid: null, name: 'Guest', photo: null, upi: '' };
  const tripRef = doc(db, 'trips', tripId);
  const setup = writeBatch(db);
  setup.set(tripRef, { createdBy: user.uid, ownerId: user.uid, adminUids: [], memberUids: [user.uid], members: [owner], joinCode: code, shortCode: 'ABC23E' });
  setup.set(doc(db, 'joinCodes', code), { tripId, createdBy: user.uid });
  setup.set(doc(db, 'shortCodes', 'ABC23E'), { tripId, createdBy: user.uid });
  await setup.commit();
  const batch = writeBatch(db);
  batch.update(tripRef, { members: [owner, guest] });
  for (let i = 0; i < 450; i++) {
    const id = `expense-${i}`;
    batch.set(doc(db, 'trips', tripId, 'expenses', id), encodeExpense({
      type: 'expense', createdBy: user.uid, createdAt: serverTimestamp(), amount: 1, paidBy: 'owner',
      splitType: 'exact', splits: { owner: 0.6, guest: 0.4 }, personal: false
    }));
  }
  for (const [id, type] of [['bulk-expenses', 'expense_added'], ['bulk-guest', 'member_joined'], ['bulk-dates', 'trip_updated']]) {
    batch.set(doc(db, 'trips', tripId, 'activity', id), { type, actorUid: user.uid, createdAt: serverTimestamp() });
  }
  await batch.commit();
});

test('active members can edit others’ expenses without gaining delete or nonmember access', async () => {
  const memberApp = initializeApp({ projectId: 'demo-tripsplit-rules', apiKey: 'emulator' }, 'expense-member');
  const outsiderApp = initializeApp({ projectId: 'demo-tripsplit-rules', apiKey: 'emulator' }, 'expense-outsider');
  try {
    const memberAuth = getAuth(memberApp);
    const outsiderAuth = getAuth(outsiderApp);
    connectAuthEmulator(memberAuth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
    connectAuthEmulator(outsiderAuth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
    const memberDb = getFirestore(memberApp);
    const outsiderDb = getFirestore(outsiderApp);
    connectFirestoreEmulator(memberDb, host, Number(port));
    connectFirestoreEmulator(outsiderDb, host, Number(port));
    const owner = (await createUserWithEmailAndPassword(auth, 'edit-owner@example.test', 'test-password')).user;
    const member = (await createUserWithEmailAndPassword(memberAuth, 'edit-member@example.test', 'test-password')).user;
    await createUserWithEmailAndPassword(outsiderAuth, 'edit-outsider@example.test', 'test-password');
    const tripId = 'expense-edit-access';
    const code = 'ABCDEFABCDEFABCDEFABCDEFABCDEFAD';
    const members = [
      { id: 'owner', uid: owner.uid, name: 'Owner', photo: null, upi: '' },
      { id: 'member', uid: null, name: 'Member', photo: null, upi: '' }
    ];
    const setup = writeBatch(db);
    setup.set(doc(db, 'trips', tripId), { createdBy: owner.uid, ownerId: owner.uid, adminUids: [], memberUids: [owner.uid], members, joinCode: code, shortCode: 'ABC23F' });
    setup.set(doc(db, 'joinCodes', code), { tripId, createdBy: owner.uid });
    setup.set(doc(db, 'shortCodes', 'ABC23F'), { tripId, createdBy: owner.uid });
    await setup.commit();
    await setDoc(doc(memberDb, 'joinSessions', member.uid), { tripId, code });
    const join = writeBatch(memberDb);
    join.update(doc(memberDb, 'trips', tripId), {
      members: [members[0], { ...members[1], uid: member.uid }], memberUids: [owner.uid, member.uid], joinMemberIndex: 1
    });
    join.set(doc(memberDb, 'trips', tripId, 'activity', 'joined'), { type: 'member_joined', actorUid: member.uid, createdAt: serverTimestamp() });
    await join.commit();
    const activityRef = doc(memberDb, 'trips', tripId, 'activity', 'joined');
    assert.equal((await getDoc(activityRef)).data().type, 'member_joined');
    await assert.rejects(getDoc(doc(outsiderDb, 'trips', tripId, 'activity', 'joined')), { code: 'permission-denied' });
    await assert.rejects(updateDoc(activityRef, { type: 'trip_updated' }), { code: 'permission-denied' });
    await assert.rejects(deleteDoc(activityRef), { code: 'permission-denied' });
    await assert.rejects(setDoc(doc(memberDb, 'trips', tripId, 'activity', 'bad-actor'), { type: 'expense_added', actorUid: owner.uid, createdAt: serverTimestamp() }), { code: 'permission-denied' });
    await assert.rejects(setDoc(doc(memberDb, 'trips', tripId, 'activity', 'bad-type'), { type: 'unknown', actorUid: member.uid, createdAt: serverTimestamp() }), { code: 'permission-denied' });
    await assert.rejects(setDoc(doc(outsiderDb, 'trips', tripId, 'activity', 'outsider'), { type: 'expense_added', actorUid: member.uid, createdAt: serverTimestamp() }), { code: 'permission-denied' });
    const makeExpense = (creator) => encodeExpense({
      type: 'expense', createdBy: creator, createdAt: serverTimestamp(), amount: 10, paidBy: 'owner',
      splitType: 'exact', splits: { owner: 10 }, personal: false, title: 'Meal', date: '2026-12-13'
    });
    const ownerRef = doc(db, 'trips', tripId, 'expenses', 'owner-expense');
    const memberRef = doc(memberDb, 'trips', tripId, 'expenses', 'owner-expense');
    const createExpense = writeBatch(db);
    createExpense.set(ownerRef, makeExpense(owner.uid));
    createExpense.set(doc(db, 'trips', tripId, 'activity', 'expense-created'), { type: 'expense_added', actorUid: owner.uid, createdAt: serverTimestamp() });
    await createExpense.commit();
    const editExpense = writeBatch(memberDb);
    editExpense.update(memberRef, { title: 'Edited by member' });
    editExpense.set(doc(memberDb, 'trips', tripId, 'activity', 'expense-edited'), { type: 'expense_updated', actorUid: member.uid, createdAt: serverTimestamp() });
    await editExpense.commit();
    assert.equal((await getDoc(ownerRef)).data().createdBy, owner.uid);
    const current = decodeExpense((await getDoc(memberRef)).data());
    await setDoc(memberRef, encodeExpense({
      ...current, amount: 11, splits: { owner: 6, member: 5 }, lastDraftId: 'member-edit'
    }));
    const place = { lat: 15.4, lng: 73.8, placeName: 'Goa' };
    await updateDoc(memberRef, { place });
    await assert.rejects(updateDoc(memberRef, { place: { ...place, lat: 91 } }), { code: 'permission-denied' });
    await assert.rejects(updateDoc(memberRef, { place: { ...place, other: true } }), { code: 'permission-denied' });
    await updateDoc(memberRef, { place: null });
    const itineraryRef = doc(memberDb, 'trips', tripId, 'itinerary', '2026-12-13');
    const stop = { point: new GeoPoint(place.lat, place.lng), placeName: place.placeName };
    await setDoc(itineraryRef, { stops: [stop] });
    await setDoc(itineraryRef, { stops: [stop, { point: new GeoPoint(0, 0), placeName: '' }] });
    await assert.rejects(setDoc(itineraryRef, { stops: [{ ...stop, point: 'invalid' }] }), { code: 'permission-denied' });
    await assert.rejects(setDoc(itineraryRef, { stops: Array(21).fill(stop) }), { code: 'permission-denied' });
    await assert.rejects(setDoc(doc(memberDb, 'trips', tripId, 'itinerary', 'invalid'), { stops: [stop] }), { code: 'permission-denied' });
    await assert.rejects(getDoc(doc(outsiderDb, 'trips', tripId, 'itinerary', '2026-12-13')), { code: 'permission-denied' });
    await assert.rejects(setDoc(doc(outsiderDb, 'trips', tripId, 'itinerary', '2026-12-13'), { stops: [] }), { code: 'permission-denied' });
    await assert.rejects(updateDoc(memberRef, { amount: 12 }), { code: 'permission-denied' });
    await assert.rejects(updateDoc(memberRef, { createdBy: member.uid }), { code: 'permission-denied' });
    await assert.rejects(updateDoc(memberRef, { deleted: true, deletedAt: serverTimestamp(), deletedBy: member.uid }), { code: 'permission-denied' });
    await assert.rejects(updateDoc(doc(outsiderDb, 'trips', tripId, 'expenses', 'owner-expense'), { title: 'Unauthorized' }), { code: 'permission-denied' });

    const legacy = doc(db, 'trips', tripId, 'expenses', 'legacy');
    await setDoc(legacy, makeExpense(owner.uid));
    const response = await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/demo-tripsplit-rules/databases/(default)/documents/trips/${tripId}/expenses/legacy?updateMask.fieldPaths=createdBy`, {
      method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: {} })
    });
    assert.equal(response.ok, true);
    const legacyMember = doc(memberDb, 'trips', tripId, 'expenses', 'legacy');
    await updateDoc(legacyMember, { title: 'Edited legacy expense' });
    await assert.rejects(updateDoc(legacyMember, { deleted: true, deletedAt: serverTimestamp(), deletedBy: member.uid }), { code: 'permission-denied' });
    const ownRef = doc(memberDb, 'trips', tripId, 'expenses', 'member-expense');
    await setDoc(ownRef, makeExpense(member.uid));
    await updateDoc(ownRef, { deleted: true, deletedAt: serverTimestamp(), deletedBy: member.uid });
    await updateDoc(ownerRef, { deleted: true, deletedAt: serverTimestamp(), deletedBy: owner.uid });
    const replacement = 'FEDCBAFEDCBAFEDCBAFEDCBAFEDCBAFE';
    const remove = writeBatch(db);
    remove.set(doc(db, 'joinCodes', replacement), { tripId, createdBy: owner.uid });
    remove.update(doc(db, 'trips', tripId), { memberUids: [owner.uid], adminUids: [], joinCode: replacement });
    remove.set(doc(db, 'trips', tripId, 'activity', 'removed'), { type: 'member_removed', actorUid: owner.uid, createdAt: serverTimestamp() });
    await remove.commit();
    await assert.rejects(updateDoc(legacyMember, { title: 'Removed member edit' }), { code: 'permission-denied' });
    await assert.rejects(setDoc(itineraryRef, { stops: [] }), { code: 'permission-denied' });
    await assert.rejects(getDoc(activityRef), { code: 'permission-denied' });
  } finally {
    await Promise.all([deleteApp(memberApp), deleteApp(outsiderApp)]);
  }
});
