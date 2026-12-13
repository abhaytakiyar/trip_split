import { strict as assert } from 'node:assert';
import { after, test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDoc, getFirestore, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Run only with the Firestore and Auth emulators.');
const apps = [];
async function client(name, signedIn = true) {
  const app = initializeApp({ projectId: 'demo-tripsplit-rules', apiKey: 'emulator' }, name);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const user = signedIn ? (await createUserWithEmailAndPassword(auth, `${name}@example.test`, 'test-password')).user : null;
  const db = getFirestore(app);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  connectFirestoreEmulator(db, host, Number(port));
  return { db, uid: user?.uid };
}
after(async () => Promise.all(apps.map(deleteApp)));

test('feedback is authenticated, bounded, and private from app users', async () => {
  const author = await client('feedback-author');
  const other = await client('feedback-other');
  const anonymous = await client('feedback-anonymous', false);
  const entry = { uid: author.uid, message: 'A suggestion', version: '1.2.0', createdAt: serverTimestamp() };
  const ref = doc(author.db, 'feedback', 'test-feedback');
  await setDoc(ref, entry);
  await assert.rejects(getDoc(ref), { code: 'permission-denied' });
  await assert.rejects(getDoc(doc(other.db, 'feedback', ref.id)), { code: 'permission-denied' });
  await assert.rejects(updateDoc(ref, { message: 'Changed' }), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(anonymous.db, 'feedback', 'anonymous'), entry), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(other.db, 'feedback', 'forged'), entry), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(author.db, 'feedback', 'large'), { ...entry, message: 'x'.repeat(2001) }), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(author.db, 'feedback', 'extra'), { ...entry, role: 'admin' }), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(author.db, 'feedback', 'timestamp'), { ...entry, createdAt: new Date(0) }), { code: 'permission-denied' });
});
