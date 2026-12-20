import { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged, signInWithPopup, signInWithRedirect, getRedirectResult,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, updateProfile, signOut, sendPasswordResetEmail
} from 'firebase/auth';
import { auth, googleProvider, firebaseBackendEnabled } from '../firebase';
import { watchDemoProfile } from '../lib/demoDb';
import { watchAccountProfile } from '../lib/firestoreDb';

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

const DEMO_KEY = 'tripsplit-demo-user';
const demoUser = (name = 'Abhay') => ({ uid: 'demo-user', displayName: name, email: 'demo@tripsplit.app', photoURL: null });

function DemoAuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const savedName = localStorage.getItem(DEMO_KEY);
    return savedName ? demoUser(savedName) : import.meta.env.DEV ? demoUser() : null;
  });
  const [demoProfile, setDemoProfile] = useState(null);
  const [freshLogin, setFreshLogin] = useState(false);
  const uid = user?.uid;
  useEffect(() => {
    if (!uid) { setDemoProfile(null); return; }
    let active = true;
    const unsubscribe = watchDemoProfile(user, (profile) => {
      if (!active) return;
      setDemoProfile(profile);
      setUser((current) => current?.uid === uid && (current.displayName !== profile.name || current.photoURL !== profile.photo)
        ? { ...current, displayName: profile.name, photoURL: profile.photo } : current);
    });
    return () => { active = false; unsubscribe(); };
  }, [uid]);
  const login = async (name) => { localStorage.setItem(DEMO_KEY, name); setUser(demoUser(name)); setFreshLogin(true); };
  const value = {
    user, demoProfile, loading: false, demo: true, freshLogin, dismissWelcome: () => setFreshLogin(false),
    google: () => login('Abhay'),
    emailIn: () => login('Abhay'),
    emailUp: (name) => login(name || 'Abhay'),
    reset: async () => {},
    logout: async () => { localStorage.removeItem(DEMO_KEY); setUser(null); }
  };
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function AuthProvider({ children }) {
  return firebaseBackendEnabled ? <FirebaseAuthProvider>{children}</FirebaseAuthProvider> : <DemoAuthProvider>{children}</DemoAuthProvider>;
}

function FirebaseAuthProvider({ children }) {
  const [user, setUser] = useState(undefined);
  const [profileState, setProfileState] = useState({ uid: null, profile: undefined, error: '' });
  const [freshLogin, setFreshLogin] = useState(false);
  const prev = useRef(undefined);

  useEffect(() => {
    // Google redirect sign-in lands on a fresh page load, so check it explicitly.
    getRedirectResult(auth).then((r) => r?.user && setFreshLogin(true)).catch(() => {});
    return onAuthStateChanged(auth, (u) => {
      // signed-out -> signed-in in this session = a real login, not a restored session
      if (prev.current === null && u) setFreshLogin(true);
      prev.current = u;
      setUser(u);
    });
  }, []);
  useEffect(() => {
    if (!user?.uid) { setProfileState({ uid: null, profile: undefined, error: '' }); return undefined; }
    const uid = user.uid;
    setProfileState({ uid, profile: undefined, error: '' });
    return watchAccountProfile(uid, (profile) => setProfileState({ uid, profile, error: '' }),
      (error) => setProfileState({ uid, profile: undefined, error: error.message }));
  }, [user?.uid]);

  const accountProfile = profileState.uid === user?.uid ? profileState.profile : undefined;
  const profileError = profileState.uid === user?.uid ? profileState.error : '';
  const value = {
    user: user && accountProfile ? { ...user, uid: user.uid, email: user.email, metadata: user.metadata,
      displayName: accountProfile.name, photoURL: accountProfile.photo, upi: accountProfile.upi } : user,
    accountProfile, profileError,
    loading: user === undefined,
    freshLogin,
    dismissWelcome: () => setFreshLogin(false),
    async google() {
      try {
        await signInWithPopup(auth, googleProvider);
      } catch (e) {
        // Installed iOS/Android PWAs often block popups
        if (/popup-blocked|operation-not-supported|cancelled-popup/.test(e.code || '')) await signInWithRedirect(auth, googleProvider);
        else throw e;
      }
    },
    emailIn: (email, pw) => signInWithEmailAndPassword(auth, email, pw),
    async emailUp(name, email, pw) {
      const cred = await createUserWithEmailAndPassword(auth, email, pw);
      await updateProfile(cred.user, { displayName: name });
      setUser({ ...cred.user, displayName: name });
    },
    reset: (email) => sendPasswordResetEmail(auth, email),
    logout: () => signOut(auth)
  };
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
