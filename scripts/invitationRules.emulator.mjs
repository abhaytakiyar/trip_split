import { strict as assert } from 'node:assert';
import { after, test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDoc, getFirestore, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error('Run only with the Firestore and Auth emulators.');
}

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
after(async () => Promise.all(apps.map(deleteApp)));

test('invite possession gates trip access and only the joining member can change', async () => {
  const owner = client('owner');
  const guest = client('guest');
  const ownerUid = (await createUserWithEmailAndPassword(owner.auth, 'owner-invites@example.test', 'test-password')).user.uid;
  const guestUid = (await createUserWithEmailAndPassword(guest.auth, 'guest-invites@example.test', 'test-password')).user.uid;
  const code = '0123456789ABCDEF0123456789ABCDEF';
  const members = [
    { id: 'owner', uid: ownerUid, name: 'Owner', photo: null, upi: '' },
    { id: 'guest', uid: null, name: 'Guest', photo: null, upi: '' }
  ];
  const trip = { createdBy: ownerUid, ownerId: ownerUid, adminUids: [], memberUids: [ownerUid], members, joinCode: code, shortCode: 'ABC234' };
  const ownerTrip = doc(owner.db, 'trips', 'invite-test');
  const guestTrip = doc(guest.db, 'trips', 'invite-test');
  const batch = writeBatch(owner.db);
  batch.set(ownerTrip, trip);
  batch.set(doc(owner.db, 'joinCodes', code), { tripId: ownerTrip.id, createdBy: ownerUid });
  batch.set(doc(owner.db, 'shortCodes', trip.shortCode), { tripId: ownerTrip.id, createdBy: ownerUid });
  await batch.commit();
  await updateDoc(ownerTrip, { name: 'Updated trip' });
  const extraGuest = { id: 'guest2', uid: null, name: 'Guest 2', photo: null, upi: '' };
  await assert.rejects(updateDoc(ownerTrip, { members: [...members, { ...extraGuest, id: 'owner' }] }), { code: 'permission-denied' });
  await updateDoc(ownerTrip, { members: [...members, extraGuest] });
  await updateDoc(ownerTrip, { members, guestRemovalIndex: 2 });
  const added = Array.from({ length: 8 }, (_, i) => ({ id: `extra${i}`, uid: null, name: `Guest ${i}`, photo: null, upi: '' }));
  await updateDoc(ownerTrip, { members: [...members, ...added] });
  for (let i = 9; i >= 2; i--) {
    await updateDoc(ownerTrip, { members: [...members, ...added.slice(0, i - 2)], guestRemovalIndex: i });
  }
  await assert.rejects(getDoc(guestTrip), { code: 'permission-denied' });
  await assert.rejects(updateDoc(guestTrip, { members, memberUids: [ownerUid, guestUid], joinMemberIndex: 1 }), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(guest.db, 'joinSessions', guestUid), { tripId: ownerTrip.id, code: 'BADCODE' }), { code: 'permission-denied' });
  assert.equal((await getDoc(doc(guest.db, 'joinCodes', code))).data().tripId, ownerTrip.id);
  await setDoc(doc(guest.db, 'joinSessions', guestUid), { tripId: ownerTrip.id, code });
  assert.equal((await getDoc(guestTrip)).data().ownerId, ownerUid);
  const claimed = [members[0], { ...members[1], uid: guestUid }];
  const tampered = [{ ...members[0], name: 'Impersonated' }, claimed[1]];
  await assert.rejects(updateDoc(guestTrip, { members: tampered, memberUids: [ownerUid, guestUid], joinMemberIndex: 1 }), { code: 'permission-denied' });
  await updateDoc(guestTrip, { members: claimed, memberUids: [ownerUid, guestUid], joinMemberIndex: 1 });
  await assert.rejects(updateDoc(ownerTrip, { members: [{ ...members[0], uid: guestUid }, claimed[1]] }), { code: 'permission-denied' });

  const replacement = 'FEDCBA9876543210FEDCBA9876543210';
  const remove = writeBatch(owner.db);
  remove.set(doc(owner.db, 'joinCodes', replacement), { tripId: ownerTrip.id, createdBy: ownerUid });
  remove.update(ownerTrip, { memberUids: [ownerUid], adminUids: [], joinCode: replacement });
  await remove.commit();
  await assert.rejects(getDoc(guestTrip), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(guest.db, 'joinSessions', guestUid), { tripId: ownerTrip.id, code }), { code: 'permission-denied' });
  const newcomer = client('newcomer');
  const newUid = (await createUserWithEmailAndPassword(newcomer.auth, 'new-invites@example.test', 'test-password')).user.uid;
  await setDoc(doc(newcomer.db, 'joinSessions', newUid), { tripId: ownerTrip.id, code: replacement });
  const newMember = { id: newUid, uid: newUid, name: 'Newcomer', photo: null, upi: '' };
  await updateDoc(doc(newcomer.db, 'trips', ownerTrip.id), { members: [...claimed, newMember], memberUids: [ownerUid, newUid], joinMemberIndex: 2 });
});

test('a guest can claim a place in a full ten-person trip', async () => {
  const owner = client('full-owner');
  const guest = client('full-guest');
  const ownerUid = (await createUserWithEmailAndPassword(owner.auth, 'full-owner@example.test', 'test-password')).user.uid;
  const guestUid = (await createUserWithEmailAndPassword(guest.auth, 'full-guest@example.test', 'test-password')).user.uid;
  const members = Array.from({ length: 10 }, (_, i) => ({
    id: `person${i}`, uid: i === 0 ? ownerUid : null, name: `Person ${i}`, photo: null, upi: ''
  }));
  const code = '11111111111111111111111111111111';
  const ref = doc(owner.db, 'trips', 'full-trip');
  const batch = writeBatch(owner.db);
  batch.set(ref, { createdBy: ownerUid, ownerId: ownerUid, adminUids: [], memberUids: [ownerUid], members, joinCode: code, shortCode: 'ABC235' });
  batch.set(doc(owner.db, 'joinCodes', code), { tripId: ref.id, createdBy: ownerUid });
  batch.set(doc(owner.db, 'shortCodes', 'ABC235'), { tripId: ref.id, createdBy: ownerUid });
  await batch.commit();
  await setDoc(doc(guest.db, 'joinSessions', guestUid), { tripId: ref.id, code });
  const claimed = members.map((member, i) => i === 9 ? { ...member, uid: guestUid } : member);
  await updateDoc(doc(guest.db, 'trips', ref.id), { members: claimed, memberUids: [ownerUid, guestUid], joinMemberIndex: 9 });
  const replacement = '22222222222222222222222222222222';
  const leave = writeBatch(guest.db);
  leave.set(doc(guest.db, 'joinCodes', replacement), { tripId: ref.id, createdBy: guestUid });
  leave.update(doc(guest.db, 'trips', ref.id), { memberUids: [ownerUid], adminUids: [], joinCode: replacement });
  await leave.commit();
  await assert.rejects(getDoc(doc(guest.db, 'trips', ref.id)), { code: 'permission-denied' });
});
