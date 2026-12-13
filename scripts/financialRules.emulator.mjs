import { strict as assert } from 'node:assert';
import { after, test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getFirestore, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { encodeExpense } from '../src/lib/financialProof.js';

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
  await batch.commit();
});
