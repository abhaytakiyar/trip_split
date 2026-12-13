import { strict as assert } from 'node:assert';
import { after, test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDoc, getFirestore, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error('Run only with the Firestore and Auth emulators.');
}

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

test('short codes require atomic approval and cannot be used to impersonate or replay', async () => {
  const owner = await client('short-owner');
  const guest = await client('short-guest');
  const attacker = await client('short-attacker');
  const code = 'ABC237';
  const privateCode = 'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC';
  const tripId = 'short-test';
  const ownerRef = doc(owner.db, 'trips', tripId);
  const guestRef = doc(guest.db, 'trips', tripId);
  const members = [
    { id: 'owner', uid: owner.uid, name: 'Owner', photo: null, upi: '' },
    { id: 'guest', uid: null, name: 'Guest', photo: null, upi: '' }
  ];
  const setup = writeBatch(owner.db);
  setup.set(ownerRef, { createdBy: owner.uid, ownerId: owner.uid, adminUids: [], memberUids: [owner.uid], members, joinCode: privateCode, shortCode: code });
  setup.set(doc(owner.db, 'joinCodes', privateCode), { tripId, createdBy: owner.uid });
  setup.set(doc(owner.db, 'shortCodes', code), { tripId, createdBy: owner.uid });
  await setup.commit();
  assert.equal((await getDoc(doc(guest.db, 'shortCodes', code))).data().tripId, tripId);
  await assert.rejects(getDoc(guestRef), { code: 'permission-denied' });
  const request = { createdBy: guest.uid, name: 'Guest', claimName: 'Guest', code, status: 'pending', createdAt: serverTimestamp() };
  await assert.rejects(setDoc(doc(attacker.db, 'trips', tripId, 'joinRequests', guest.uid), request), { code: 'permission-denied' });
  await setDoc(doc(guest.db, 'trips', tripId, 'joinRequests', guest.uid), request);
  await assert.rejects(getDoc(guestRef), { code: 'permission-denied' });
  await assert.rejects(updateDoc(doc(guest.db, 'trips', tripId, 'joinRequests', guest.uid), {
    status: 'approved', reviewedBy: guest.uid, reviewedAt: serverTimestamp()
  }), { code: 'permission-denied' });
  await assert.rejects(updateDoc(doc(owner.db, 'trips', tripId, 'joinRequests', guest.uid), {
    status: 'approved', reviewedBy: owner.uid, reviewedAt: serverTimestamp()
  }), { code: 'permission-denied' });
  const claimed = [members[0], { ...members[1], uid: guest.uid }];
  const approve = writeBatch(owner.db);
  approve.update(ownerRef, { members: claimed, memberUids: [owner.uid, guest.uid], joinMemberIndex: 1, approvedRequestUid: guest.uid });
  approve.update(doc(owner.db, 'trips', tripId, 'joinRequests', guest.uid), { status: 'approved', reviewedBy: owner.uid, reviewedAt: serverTimestamp() });
  await approve.commit();
  assert.equal((await getDoc(guestRef)).data().memberUids.includes(guest.uid), true);
  await assert.rejects(updateDoc(doc(guest.db, 'trips', tripId, 'joinRequests', guest.uid), request), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(attacker.db, 'joinSessions', attacker.uid), { tripId, code }), { code: 'permission-denied' });
  const remove = writeBatch(owner.db);
  const replacement = 'EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE';
  remove.set(doc(owner.db, 'joinCodes', replacement), { tripId, createdBy: owner.uid });
  remove.update(ownerRef, { memberUids: [owner.uid], adminUids: [], joinCode: replacement });
  await remove.commit();
  await assert.rejects(updateDoc(ownerRef, {
    memberUids: [owner.uid, guest.uid], members: claimed, joinMemberIndex: 1, approvedRequestUid: guest.uid
  }), { code: 'permission-denied' });
});

test('admins can approve guest claims at capacity and stale requests cannot be approved', async () => {
  const owner = await client('short-full-owner');
  const admin = await client('short-full-admin');
  const guest = await client('short-full-guest');
  const other = await client('short-full-other');
  const tripId = 'short-full';
  const code = 'ABC238';
  const privateCode = 'DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD';
  const members = Array.from({ length: 10 }, (_, i) => ({
    id: `m${i}`, uid: i === 0 ? owner.uid : null, name: `Member ${i}`, photo: null, upi: ''
  }));
  const tripRef = doc(owner.db, 'trips', tripId);
  const setup = writeBatch(owner.db);
  setup.set(tripRef, { createdBy: owner.uid, ownerId: owner.uid, adminUids: [], memberUids: [owner.uid], members, joinCode: privateCode, shortCode: code });
  setup.set(doc(owner.db, 'joinCodes', privateCode), { tripId, createdBy: owner.uid });
  setup.set(doc(owner.db, 'shortCodes', code), { tripId, createdBy: owner.uid });
  await setup.commit();
  const sendRequest = (person, invite = code) => setDoc(doc(person.db, 'trips', tripId, 'joinRequests', person.uid), {
    createdBy: person.uid, name: 'Requester', claimName: '', code: invite, status: 'pending', createdAt: serverTimestamp()
  });
  await sendRequest(admin);
  const firstMembers = members.map((member, i) => i === 9 ? { ...member, uid: admin.uid } : member);
  const first = writeBatch(owner.db);
  first.update(tripRef, { members: firstMembers, memberUids: [owner.uid, admin.uid], joinMemberIndex: 9, approvedRequestUid: admin.uid });
  first.update(doc(owner.db, 'trips', tripId, 'joinRequests', admin.uid), { status: 'approved', reviewedBy: owner.uid, reviewedAt: serverTimestamp() });
  await first.commit();
  await updateDoc(tripRef, { adminUids: [admin.uid] });
  await sendRequest(guest);
  await sendRequest(other);
  const secondMembers = firstMembers.map((member, i) => i === 8 ? { ...member, uid: guest.uid } : member);
  const second = writeBatch(admin.db);
  second.update(doc(admin.db, 'trips', tripId), { members: secondMembers, memberUids: [owner.uid, admin.uid, guest.uid], joinMemberIndex: 8, approvedRequestUid: guest.uid });
  second.update(doc(admin.db, 'trips', tripId, 'joinRequests', guest.uid), { status: 'approved', reviewedBy: admin.uid, reviewedAt: serverTimestamp() });
  await second.commit();
  const competing = writeBatch(owner.db);
  competing.update(tripRef, { members: firstMembers.map((member, i) => i === 8 ? { ...member, uid: other.uid } : member), memberUids: [owner.uid, admin.uid, guest.uid, other.uid], joinMemberIndex: 8, approvedRequestUid: other.uid });
  competing.update(doc(owner.db, 'trips', tripId, 'joinRequests', other.uid), { status: 'approved', reviewedBy: owner.uid, reviewedAt: serverTimestamp() });
  await assert.rejects(competing.commit(), { code: 'permission-denied' });
  const append = writeBatch(owner.db);
  append.update(tripRef, { members: [...secondMembers, { id: other.uid, uid: other.uid, name: 'Extra', photo: null, upi: '' }], memberUids: [owner.uid, admin.uid, guest.uid, other.uid], joinMemberIndex: 10, approvedRequestUid: other.uid });
  append.update(doc(owner.db, 'trips', tripId, 'joinRequests', other.uid), { status: 'approved', reviewedBy: owner.uid, reviewedAt: serverTimestamp() });
  await assert.rejects(append.commit(), { code: 'permission-denied' });
  const rotation = writeBatch(owner.db);
  rotation.set(doc(owner.db, 'shortCodes', 'ABC239'), { tripId, createdBy: owner.uid });
  rotation.update(tripRef, { shortCode: 'ABC239' });
  await rotation.commit();
  const stale = writeBatch(owner.db);
  stale.update(tripRef, { members: secondMembers.map((member, i) => i === 7 ? { ...member, uid: other.uid } : member), memberUids: [owner.uid, admin.uid, guest.uid, other.uid], joinMemberIndex: 7, approvedRequestUid: other.uid });
  stale.update(doc(owner.db, 'trips', tripId, 'joinRequests', other.uid), { status: 'approved', reviewedBy: owner.uid, reviewedAt: serverTimestamp() });
  await assert.rejects(stale.commit(), { code: 'permission-denied' });
  await assert.rejects(sendRequest(other), { code: 'permission-denied' });
  await sendRequest(other, 'ABC239');
  await updateDoc(doc(admin.db, 'trips', tripId, 'joinRequests', other.uid), { status: 'rejected', reviewedBy: admin.uid, reviewedAt: serverTimestamp() });
  assert.equal((await getDoc(doc(other.db, 'trips', tripId, 'joinRequests', other.uid))).data().status, 'rejected');
});
