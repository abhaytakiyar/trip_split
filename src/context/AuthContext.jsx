import { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged, signInWithPopup, signInWithRedirect, getRedirectResult,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, updateProfile, signOut, sendPasswordResetEmail
} from 'firebase/auth';
import { auth, googleProvider, firebaseConfigured } from '../firebase';

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

const DEMO_KEY = 'tripsplit-demo-user';
const demoUser = (name = 'Abhay') => ({ uid: 'demo-user', displayName: name, email: 'demo@tripsplit.app', photoURL: null });

function DemoAuthProvider({ children }) {
  const [user, setUser] = useState(() => (localStorage.getItem(DEMO_KEY) ? demoUser(localStorage.getItem(DEMO_KEY)) : null));
  const [freshLogin, setFreshLogin] = useState(false);
  const login = async (name) => { localStorage.setItem(DEMO_KEY, name); setUser(demoUser(name)); setFreshLogin(true); };
  const value = {
    user, loading: false, demo: true, freshLogin, dismissWelcome: () => setFreshLogin(false),
    google: () => login('Abhay'),
    emailIn: () => login('Abhay'),
    emailUp: (name) => login(name || 'Abhay'),
    reset: async () => {},
    logout: async () => { localStorage.removeItem(DEMO_KEY); setUser(null); }
  };
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function AuthProvider({ children }) {
  return firebaseConfigured ? <FirebaseAuthProvider>{children}</FirebaseAuthProvider> : <DemoAuthProvider>{children}</DemoAuthProvider>;
}

function FirebaseAuthProvider({ children }) {
  const [user, setUser] = useState(undefined);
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

  const value = {
    user,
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
