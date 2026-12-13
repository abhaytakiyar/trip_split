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

test('profiles are private and members may edit only their own trip profile', async () => {
  const owner = await client('profile-owner');
  const other = await client('profile-other');
  const profile = { name: 'Owner', upi: 'owner@bank', photo: null };
  await setDoc(doc(owner.db, 'users', owner.uid), profile);
  await assert.rejects(getDoc(doc(other.db, 'users', owner.uid)), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(other.db, 'users', owner.uid), profile), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(owner.db, 'users', owner.uid), { ...profile, upi: 'invalid' }), { code: 'permission-denied' });
  const tripId = 'profile-test';
  const code = 'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF';
  const members = Array.from({ length: 10 }, (_, i) => ({
    id: `m${i}`, uid: i === 0 ? owner.uid : null, name: `Member ${i}`, photo: null, upi: ''
  }));
  const trip = doc(owner.db, 'trips', tripId);
  const setup = writeBatch(owner.db);
  setup.set(trip, { createdBy: owner.uid, ownerId: owner.uid, adminUids: [], memberUids: [owner.uid], members, joinCode: code, shortCode: 'ABC23B' });
  setup.set(doc(owner.db, 'joinCodes', code), { tripId, createdBy: owner.uid });
  setup.set(doc(owner.db, 'shortCodes', 'ABC23B'), { tripId, createdBy: owner.uid });
  await setup.commit();
  const updated = members.map((member, i) => i === 0 ? { ...member, ...profile } : member);
  await updateDoc(trip, { members: updated, profileMemberIndex: 0, profileUpdateId: '0123456789ABCDEF0123456789ABCDEF' });
  const tampered = updated.map((member, i) => i === 0 ? { ...member, name: 'New name' } : i === 1 ? { ...member, name: 'Impersonated' } : member);
  await assert.rejects(updateDoc(trip, { members: tampered, profileMemberIndex: 0, profileUpdateId: '11111111111111111111111111111111' }), { code: 'permission-denied' });
  await assert.rejects(updateDoc(doc(other.db, 'trips', tripId), { members: updated, profileMemberIndex: 0, profileUpdateId: '22222222222222222222222222222222' }), { code: 'permission-denied' });
  await assert.rejects(updateDoc(trip, { members: updated.map((member, i) => i === 0 ? { ...member, uid: other.uid } : member), profileMemberIndex: 0, profileUpdateId: '33333333333333333333333333333333' }), { code: 'permission-denied' });
  await setDoc(doc(other.db, 'joinSessions', other.uid), { tripId, code });
  const joined = updated.map((member, i) => i === 9 ? { ...member, uid: other.uid } : member);
  const otherTrip = doc(other.db, 'trips', tripId);
  await updateDoc(otherTrip, { members: joined, memberUids: [owner.uid, other.uid], joinMemberIndex: 9 });
  const edited = joined.map((member, i) => i === 9 ? { ...member, name: 'New name', upi: 'other@bank' } : member);
  await updateDoc(otherTrip, { members: edited, profileMemberIndex: 9, profileUpdateId: '44444444444444444444444444444444' });
  await assert.rejects(updateDoc(otherTrip, { members: edited.map((member, i) => i === 0 ? { ...member, name: 'Forged' } : member),
    profileMemberIndex: 0, profileUpdateId: '55555555555555555555555555555555' }), { code: 'permission-denied' });
});
