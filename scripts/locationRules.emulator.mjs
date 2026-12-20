import { strict as assert } from 'node:assert';
import { after, test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDoc, getFirestore, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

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

test('location fields are validated and writable only by owners and admins', async () => {
  const owner = await client('location-owner');
  const member = await client('location-member');
  const outsider = await client('location-outsider');
  const tripId = 'location-test';
  const code = 'ABCDEF0123456789ABCDEF0123456789';
  const members = [
    { id: 'owner', uid: owner.uid, name: 'Owner', photo: null, upi: '' },
    { id: 'member', uid: null, name: 'Member', photo: null, upi: '' }
  ];
  const tripRef = doc(owner.db, 'trips', tripId);
  const setup = writeBatch(owner.db);
  setup.set(tripRef, { createdBy: owner.uid, ownerId: owner.uid, adminUids: [], memberUids: [owner.uid], members, joinCode: code, shortCode: 'ABC23C' });
  setup.set(doc(owner.db, 'joinCodes', code), { tripId, createdBy: owner.uid });
  setup.set(doc(owner.db, 'shortCodes', 'ABC23C'), { tripId, createdBy: owner.uid });
  await setup.commit();
  await setDoc(doc(member.db, 'joinSessions', member.uid), { tripId, code });
  await updateDoc(doc(member.db, 'trips', tripId), { members: [members[0], { ...members[1], uid: member.uid }], memberUids: [owner.uid, member.uid], joinMemberIndex: 1 });
  await updateDoc(tripRef, { lat: 10, lng: 20, placeName: 'Example', tag: 'Food' });
  await assert.rejects(updateDoc(doc(member.db, 'trips', tripId), { lat: 12 }), { code: 'permission-denied' });
  await assert.rejects(getDoc(doc(outsider.db, 'trips', tripId)), { code: 'permission-denied' });
  await assert.rejects(updateDoc(tripRef, { lat: 91 }), { code: 'permission-denied' });
  await assert.rejects(updateDoc(tripRef, { lng: '20' }), { code: 'permission-denied' });
  await assert.rejects(updateDoc(tripRef, { placeName: 'x'.repeat(101) }), { code: 'permission-denied' });
  await assert.rejects(updateDoc(tripRef, { tag: 'Other' }), { code: 'permission-denied' });
  await updateDoc(tripRef, { adminUids: [member.uid] });
  await updateDoc(doc(member.db, 'trips', tripId), { lat: -90, lng: 180, tag: 'Hills' });
  await updateDoc(tripRef, { lat: null, lng: null, placeName: '', tag: '' });
  assert.equal((await getDoc(tripRef)).data().lat, null);
});
