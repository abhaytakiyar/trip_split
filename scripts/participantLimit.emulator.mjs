import { strict as assert } from 'node:assert';
import { after, test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDoc, getFirestore, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error('Run only with the Firestore and Auth emulators.');
}

const projectId = 'demo-tripsplit-rules';
const app = initializeApp({ projectId, apiKey: 'emulator' });
const auth = getAuth(app);
connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
const db = getFirestore(app);
const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
connectFirestoreEmulator(db, host, Number(port));
after(() => deleteApp(app));

test('rules cap participants and make oversized legacy trips read-only', async () => {
  const { user } = await createUserWithEmailAndPassword(auth, 'owner@example.test', 'test-password');
  const members = Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, name: `Member ${i}`, uid: i === 0 ? user.uid : null, photo: null, upi: '' }));
  const code = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  const trip = { createdBy: user.uid, ownerId: user.uid, adminUids: [], memberUids: [user.uid], members, joinCode: code, shortCode: 'ABC236' };
  const allowed = doc(db, 'trips', 'limit');
  const batch = writeBatch(db);
  batch.set(allowed, trip);
  batch.set(doc(db, 'joinCodes', code), { tripId: allowed.id, createdBy: user.uid });
  batch.set(doc(db, 'shortCodes', trip.shortCode), { tripId: allowed.id, createdBy: user.uid });
  await batch.commit();
  const tooMany = writeBatch(db);
  const tooManyCode = 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
  const tooManyShort = 'ABC23A';
  tooMany.set(doc(db, 'trips', 'too-many'), { ...trip, joinCode: tooManyCode, shortCode: tooManyShort, members: [...members, { id: 'm10', uid: null }] });
  tooMany.set(doc(db, 'joinCodes', tooManyCode), { tripId: 'too-many', createdBy: user.uid });
  tooMany.set(doc(db, 'shortCodes', tooManyShort), { tripId: 'too-many', createdBy: user.uid });
  await assert.rejects(tooMany.commit(), { code: 'permission-denied' });
  await assert.rejects(updateDoc(allowed, { members: [...members, { id: 'm10', uid: null }] }), { code: 'permission-denied' });
  await setDoc(doc(db, 'trips', allowed.id, 'expenses', 'allowed'), {
    type: 'expense', createdBy: user.uid, createdAt: serverTimestamp(), amount: 1,
    paidBy: 'm0', splitType: 'equal', personal: false, amountCents: 100, financialVersion: 3,
    payerIndex: 0, financialIds: ['m0', '', '', '', '', '', '', '', '', ''],
    paidCents: [100, 0, 0, 0, 0, 0, 0, 0, 0, 0], splitValues: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  });

  const legacyMembers = [...members, { id: 'm10', uid: null }];
  const fields = {
    createdBy: { stringValue: user.uid }, ownerId: { stringValue: user.uid },
    adminUids: { arrayValue: { values: [] } }, memberUids: { arrayValue: { values: [{ stringValue: user.uid }] } },
    members: { arrayValue: { values: legacyMembers.map((member) => ({ mapValue: { fields: {
      id: { stringValue: member.id }, uid: member.uid ? { stringValue: member.uid } : { nullValue: null }
    } } })) } }
  };
  const response = await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/${projectId}/databases/(default)/documents/trips/legacy`, {
    method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields })
  });
  assert.equal(response.ok, true, await response.text());
  const legacy = doc(db, 'trips', 'legacy');
  assert.equal((await getDoc(legacy)).data().members.length, 11);
  await assert.rejects(updateDoc(legacy, { name: 'changed' }), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(db, 'trips', 'legacy', 'expenses', 'new'), {
    type: 'expense', createdBy: user.uid, createdAt: serverTimestamp(), amount: 1
  }), { code: 'permission-denied' });
});
