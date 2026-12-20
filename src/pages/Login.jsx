import { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Mail, Plane } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ThemeToggle, AppFooter } from '../components/ui';

const ERRORS = {
  'auth/invalid-credential': 'Wrong email or password',
  'auth/email-already-in-use': 'Account exists — sign in instead',
  'auth/weak-password': 'Password must be 6+ characters',
  'auth/invalid-email': 'That email looks off',
  'auth/unauthorized-domain': 'Sign-in is unavailable at this address. Please contact support.',
  'auth/network-request-failed': 'Check your internet connection and try again.',
  'auth/too-many-requests': 'Too many attempts. Please wait and try again.',
  'auth/popup-blocked': 'Your browser blocked the sign-in window. Allow pop-ups and try again.',
  'auth/popup-closed-by-user': 'The sign-in window was closed. Please try again.',
  'auth/user-disabled': 'This account has been disabled. Please contact support.'
};

export default function Login() {
  const { user, google, emailIn, emailUp, reset } = useAuth();
  const loc = useLocation();
  const [mode, setMode] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', pw: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={loc.state?.from || '/'} replace />;

  const run = async (fn) => {
    setErr(''); setBusy(true);
    try { await fn(); } catch (e) {
      if (!ERRORS[e.code]) console.error('Sign-in failed:', e);
      setErr(ERRORS[e.code] || 'Could not complete your request. Please try again.');
    } finally { setBusy(false); }
  };
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="page login">
      <div className="login-theme row gap"><ThemeToggle /></div>
      <div className="login-hero">
        <div className="logo-orb big"><Plane size={38} aria-hidden="true" /></div>
        <h1 className="brand">Trip<span>Split</span></h1>
        <p className="tagline">Plan trips together. Keep shared expenses clear and fair.</p>
        <div className="feature-pills">
          <span>Statement import</span><span>Automatic categorization</span><span>Expense review</span><span>Live balances</span>
        </div>
      </div>

      <div className="card glass login-card">
        {!mode && (
          <>
            <button className="btn primary block" disabled={busy} onClick={() => run(google)}>
              <svg width="18" height="18" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.7-.4-4z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.7-.4-4z"/></svg>
              Continue with Google
            </button>
            <button className="btn ghost block" onClick={() => setMode('in')}><Mail size={18} /> Use email</button>
          </>
        )}
        {mode && (
          <form onSubmit={(e) => { e.preventDefault(); run(() => mode === 'up' ? emailUp(form.name, form.email, form.pw) : emailIn(form.email, form.pw)); }}>
            {mode === 'up' && <input className="input" placeholder="Your name" value={form.name} onChange={set('name')} required />}
            <input className="input" type="email" placeholder="Email" autoComplete="email" value={form.email} onChange={set('email')} required />
            <input className="input" type="password" placeholder="Password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'} value={form.pw} onChange={set('pw')} required minLength={6} />
            <button className="btn primary block" disabled={busy}>{mode === 'up' ? 'Create account' : 'Sign in'}</button>
            <div className="row between small">
              <button type="button" className="link" onClick={() => setMode(mode === 'up' ? 'in' : 'up')}>
                {mode === 'up' ? 'Have an account? Sign in' : 'New here? Create account'}
              </button>
              {mode === 'in' && <button type="button" className="link" onClick={() => form.email ? run(async () => { await reset(form.email); setErr('Reset link sent'); }) : setErr('Enter your email first')}>Forgot?</button>}
            </div>
            <button type="button" className="link small" onClick={() => setMode(null)}>← Back</button>
          </form>
        )}
        {err && <p className="error">{err}</p>}
      </div>
      <AppFooter />
    </div>
  );
}
