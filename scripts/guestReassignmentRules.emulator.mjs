import { strict as assert } from 'node:assert';
import { after, test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
import {
  connectFirestoreEmulator, deleteField, doc, getDoc, getFirestore, runTransaction,
  serverTimestamp, setDoc, updateDoc, writeBatch
} from 'firebase/firestore';
import { decodeExpense, encodeExpense } from '../src/lib/financialProof.js';
import { reassignGuestTransaction } from '../src/lib/guestReassignment.js';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Run only with the Firestore and Auth emulators.');
const apps = [];
function client(name) {
  const app = initializeApp({ projectId: 'demo-tripsplit-rules', apiKey: 'emulator' }, name);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const db = getFirestore(app);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  connectFirestoreEmulator(db, host, Number(port));
  return { auth, db };
}
after(() => Promise.all(apps.map(deleteApp)));

test('only managers can lock and atomically reassign guest expenses and legacy settlements', async () => {
  const ownerClient = client('transfer-owner');
  const memberClient = client('transfer-member');
  const owner = (await createUserWithEmailAndPassword(ownerClient.auth, 'transfer-owner@example.test', 'test-password')).user;
  const member = (await createUserWithEmailAndPassword(memberClient.auth, 'transfer-member@example.test', 'test-password')).user;
  const tripId = 'guest-transfer-test';
  const code = 'ABCDEFABCDEFABCDEFABCDEFABCDEFBA';
  const ownerMember = { id: 'owner', uid: owner.uid, name: 'Owner', photo: null, upi: '' };
  const guest = { id: 'guest', uid: null, name: 'Guest', photo: null, upi: '' };
  const target = { id: 'target', uid: null, name: 'Target', photo: null, upi: '' };
  const tripRef = doc(ownerClient.db, 'trips', tripId);
  const setup = writeBatch(ownerClient.db);
  setup.set(tripRef, { createdBy: owner.uid, ownerId: owner.uid, adminUids: [], memberUids: [owner.uid],
    members: [ownerMember, guest, target], joinCode: code, shortCode: 'GHT23D' });
  setup.set(doc(ownerClient.db, 'joinCodes', code), { tripId, createdBy: owner.uid });
  setup.set(doc(ownerClient.db, 'shortCodes', 'GHT23D'), { tripId, createdBy: owner.uid });
  await setup.commit();
  await setDoc(doc(memberClient.db, 'joinSessions', member.uid), { tripId, code });
  const joined = { ...target, uid: member.uid };
  await updateDoc(doc(memberClient.db, 'trips', tripId), {
    members: [ownerMember, guest, joined], memberUids: [owner.uid, member.uid], joinMemberIndex: 2
  });
  const expenseRef = doc(ownerClient.db, 'trips', tripId, 'expenses', 'expense');
  await setDoc(expenseRef, encodeExpense({ type: 'expense', createdBy: owner.uid, createdAt: serverTimestamp(),
    title: 'Meal', date: '2026-12-13', amount: 12, paidBy: 'guest', payerAmounts: { guest: 4, target: 8 },
    splitType: 'equal', splits: { guest: 1, target: 1, owner: 1 }, personal: false }));
  const settlementRef = doc(ownerClient.db, 'trips', tripId, 'expenses', 'legacy-settlement');
  const url = `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/demo-tripsplit-rules/databases/(default)/documents/trips/${tripId}/expenses/legacy-settlement`;
  const response = await fetch(url, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { type: { stringValue: 'settlement' }, paidBy: { stringValue: 'guest' },
      to: { stringValue: 'target' }, amount: { integerValue: '4' }, date: { stringValue: '2026-12-13' } } }) });
  assert.equal(response.ok, true);
  const lock = { id: 'ABCDEFABCDEFABCDEFABCDEFABCDEFBB', by: owner.uid, startedAt: serverTimestamp(),
    sourceIndex: 1, targetIndex: 2, sourceId: 'guest', targetId: 'target' };
  await assert.rejects(updateDoc(doc(memberClient.db, 'trips', tripId), {
    guestTransfer: { ...lock, by: member.uid }
  }), { code: 'permission-denied' });
  await assert.rejects(updateDoc(settlementRef, { paidBy: 'target' }), { code: 'permission-denied' });
  await updateDoc(tripRef, { guestTransfer: lock });
  await assert.rejects(updateDoc(doc(memberClient.db, 'trips', tripId, 'expenses', 'expense'), { title: 'Concurrent edit' }), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(memberClient.db, 'trips', tripId, 'expenses', 'new'), encodeExpense({
    type: 'expense', createdBy: member.uid, createdAt: serverTimestamp(), amount: 1, paidBy: 'target',
    splitType: 'equal', splits: { target: 1 }, personal: false
  })), { code: 'permission-denied' });
  await assert.rejects(runTransaction(ownerClient.db, async (tx) => {
    await tx.get(tripRef);
    await tx.get(settlementRef);
    tx.update(settlementRef, { paidBy: 'target', amount: 500 });
    tx.update(tripRef, { guestTransfer: deleteField() });
  }), { code: 'permission-denied' });
  await runTransaction(ownerClient.db, async (tx) => {
    const trip = await tx.get(tripRef);
    const expense = await tx.get(expenseRef);
    const settlement = await tx.get(settlementRef);
    assert.equal(trip.data().guestTransfer.id, lock.id);
    const changed = reassignGuestTransaction(decodeExpense(expense.data()), 'guest', 'target');
    const changedSettlement = reassignGuestTransaction(settlement.data(), 'guest', 'target');
    tx.set(expenseRef, encodeExpense(changed));
    tx.update(settlementRef, { paidBy: changedSettlement.paidBy, to: changedSettlement.to });
    tx.update(tripRef, { guestTransfer: deleteField() });
  });
  const updated = decodeExpense((await getDoc(expenseRef)).data());
  assert.equal(updated.paidBy, 'target');
  assert.equal(updated.splitType, 'shares');
  assert.deepEqual(updated.splits, { target: 2, owner: 1 });
  assert.equal((await getDoc(settlementRef)).data().paidBy, 'target');
  assert.equal((await getDoc(settlementRef)).data().amount, 4);
  assert.equal((await getDoc(tripRef)).data().members[1].uid, null);
  await updateDoc(doc(memberClient.db, 'trips', tripId, 'expenses', 'expense'), { title: 'Editing works again' });
  const tripUrl = `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/demo-tripsplit-rules/databases/(default)/documents/trips/${tripId}?updateMask.fieldPaths=guestTransfer`;
  const staleLock = await fetch(tripUrl, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { guestTransfer: { mapValue: { fields: {
      id: { stringValue: lock.id }, by: { stringValue: owner.uid }, startedAt: { timestampValue: '2000-01-01T00:00:00Z' },
      sourceIndex: { integerValue: '1' }, targetIndex: { integerValue: '2' },
      sourceId: { stringValue: 'guest' }, targetId: { stringValue: 'target' }
    } } } } }) });
  assert.equal(staleLock.ok, true);
  await updateDoc(expenseRef, { title: 'Expired lock allows edits' });
  assert.equal((await getDoc(expenseRef)).data().title, 'Expired lock allows edits');
  await updateDoc(tripRef, { guestTransfer: deleteField() });
  assert.equal((await getDoc(tripRef)).data().guestTransfer, undefined);
  await updateDoc(doc(memberClient.db, 'trips', tripId, 'expenses', 'expense'), { title: 'Expired lock does not block edits' });
  await updateDoc(tripRef, { guestTransfer: lock });
  await updateDoc(tripRef, { guestTransfer: deleteField() });
  const manyRefs = Array.from({ length: 450 }, (_, index) => doc(ownerClient.db, 'trips', tripId, 'expenses', `bulk-transfer-${index}`));
  const seed = writeBatch(ownerClient.db);
  for (const ref of manyRefs) {
    seed.set(ref, encodeExpense({ type: 'expense', createdBy: owner.uid, createdAt: serverTimestamp(),
      title: 'Bulk', date: '2026-12-13', amount: 1, paidBy: 'guest',
      splitType: 'equal', splits: { guest: 1, target: 1 }, personal: false }));
  }
  await seed.commit();
  await updateDoc(tripRef, { guestTransfer: lock });
  await runTransaction(ownerClient.db, async (tx) => {
    await tx.get(tripRef);
    const expenses = await Promise.all(manyRefs.map((ref) => tx.get(ref)));
    for (const expense of expenses) {
      tx.set(expense.ref, encodeExpense(reassignGuestTransaction(decodeExpense(expense.data()), 'guest', 'target')));
    }
    tx.update(tripRef, { guestTransfer: deleteField() });
    tx.set(doc(ownerClient.db, 'trips', tripId, 'activity', 'bulk-transferred'),
      { type: 'expense_updated', actorUid: owner.uid, createdAt: serverTimestamp() });
  });
  assert.equal(decodeExpense((await getDoc(manyRefs[449])).data()).paidBy, 'target');
});
