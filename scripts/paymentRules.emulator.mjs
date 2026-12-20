import { strict as assert } from 'node:assert';
import { after, test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDoc, getFirestore, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Run only with the Firestore and Auth emulators.');
const apps = [];
async function client(name) {
  const app = initializeApp({ projectId: 'demo-tripsplit-rules', apiKey: 'emulator' }, name);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const { user } = await createUserWithEmailAndPassword(auth, `${name}@example.test`, 'test-password');
  const db = getFirestore(app);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  connectFirestoreEmulator(db, host, Number(port));
  return { db, uid: user.uid };
}
after(async () => Promise.all(apps.map(deleteApp)));

test('only the recipient can review and only the payer can withdraw a pending payment', async () => {
  const payer = await client('payment-payer');
  const recipient = await client('payment-recipient');
  const outsider = await client('payment-outsider');
  const tripId = 'payment-test';
  const code = 'ABCDEF0123456789ABCDEF0123456789';
  const members = [
    { id: 'payer', uid: payer.uid, name: 'Payer', photo: null, upi: '' },
    { id: 'recipient', uid: null, name: 'Recipient', photo: null, upi: '' }
  ];
  const tripRef = doc(payer.db, 'trips', tripId);
  const setup = writeBatch(payer.db);
  setup.set(tripRef, { createdBy: payer.uid, ownerId: payer.uid, adminUids: [], memberUids: [payer.uid], members, joinCode: code, shortCode: 'ABC23C' });
  setup.set(doc(payer.db, 'joinCodes', code), { tripId, createdBy: payer.uid });
  setup.set(doc(payer.db, 'shortCodes', 'ABC23C'), { tripId, createdBy: payer.uid });
  await setup.commit();
  await setDoc(doc(recipient.db, 'joinSessions', recipient.uid), { tripId, code });
  await updateDoc(doc(recipient.db, 'trips', tripId), { members: [members[0], { ...members[1], uid: recipient.uid }], memberUids: [payer.uid, recipient.uid], joinMemberIndex: 1 });
  const payment = { paidBy: 'payer', to: 'recipient', payerUid: payer.uid, recipientUid: recipient.uid,
    fromIndex: 0, toIndex: 1, amountCents: 10, amount: 0.1, date: '2026-12-13', status: 'pending', createdAt: serverTimestamp() };
  const payerPayment = doc(payer.db, 'trips', tripId, 'payments', 'one');
  const recipientPayment = doc(recipient.db, 'trips', tripId, 'payments', 'one');
  await assert.rejects(setDoc(doc(payer.db, 'trips', tripId, 'payments', 'bad'), { ...payment, amount: 100 }), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(outsider.db, 'trips', tripId, 'payments', 'bad'), payment), { code: 'permission-denied' });
  const record = writeBatch(payer.db);
  record.set(payerPayment, payment);
  record.set(doc(payer.db, 'trips', tripId, 'activity', 'recorded'), { type: 'payment_recorded', actorUid: payer.uid, createdAt: serverTimestamp() });
  await record.commit();
  await assert.rejects(updateDoc(payerPayment, { status: 'confirmed', reviewedBy: payer.uid, reviewedAt: serverTimestamp() }), { code: 'permission-denied' });
  await assert.rejects(updateDoc(recipientPayment, { status: 'confirmed', amount: 50, reviewedBy: recipient.uid, reviewedAt: serverTimestamp() }), { code: 'permission-denied' });
  const confirm = writeBatch(recipient.db);
  confirm.update(recipientPayment, { status: 'confirmed', reviewedBy: recipient.uid, reviewedAt: serverTimestamp() });
  confirm.set(doc(recipient.db, 'trips', tripId, 'activity', 'confirmed'), { type: 'payment_confirmed', actorUid: recipient.uid, createdAt: serverTimestamp() });
  await confirm.commit();
  assert.equal((await getDoc(payerPayment)).data().status, 'confirmed');
  await assert.rejects(updateDoc(recipientPayment, { status: 'rejected', reviewedBy: recipient.uid, reviewedAt: serverTimestamp() }), { code: 'permission-denied' });
  await assert.rejects(updateDoc(payerPayment, { status: 'withdrawn', withdrawnBy: payer.uid, withdrawnAt: serverTimestamp() }), { code: 'permission-denied' });
  const pendingPayer = doc(payer.db, 'trips', tripId, 'payments', 'withdraw');
  const pendingRecipient = doc(recipient.db, 'trips', tripId, 'payments', 'withdraw');
  await setDoc(pendingPayer, payment);
  await assert.rejects(updateDoc(pendingRecipient, { status: 'withdrawn', withdrawnBy: recipient.uid, withdrawnAt: serverTimestamp() }), { code: 'permission-denied' });
  await assert.rejects(updateDoc(pendingPayer, { status: 'withdrawn', amount: 50, withdrawnBy: payer.uid, withdrawnAt: serverTimestamp() }), { code: 'permission-denied' });
  await updateDoc(pendingPayer, { status: 'withdrawn', withdrawnBy: payer.uid, withdrawnAt: serverTimestamp() });
  assert.equal((await getDoc(pendingPayer)).data().status, 'withdrawn');
  await assert.rejects(updateDoc(pendingRecipient, { status: 'confirmed', reviewedBy: recipient.uid, reviewedAt: serverTimestamp() }), { code: 'permission-denied' });
  await assert.rejects(updateDoc(pendingPayer, { status: 'withdrawn', withdrawnBy: payer.uid, withdrawnAt: serverTimestamp() }), { code: 'permission-denied' });
  const replacement = 'FEDCBAFEDCBAFEDCBAFEDCBAFEDCBAAA';
  const leave = writeBatch(recipient.db);
  leave.set(doc(recipient.db, 'joinCodes', replacement), { tripId, createdBy: recipient.uid });
  leave.update(doc(recipient.db, 'trips', tripId), { memberUids: [payer.uid], adminUids: [], joinCode: replacement });
  leave.set(doc(recipient.db, 'trips', tripId, 'activity', 'left'), { type: 'member_removed', actorUid: recipient.uid, createdAt: serverTimestamp() });
  await leave.commit();
  assert.equal((await getDoc(doc(payer.db, 'trips', tripId, 'activity', 'left'))).data().type, 'member_removed');
});
