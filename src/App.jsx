import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Plane } from 'lucide-react';
import { firebaseBackendEnabled, firebaseConfigured } from './firebase';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './components/ui';
import Welcome from './components/Welcome';
import Login from './pages/Login';
import Home from './pages/Home';
import Trip from './pages/Trip';
import Join from './pages/Join';
import ExpenseSync from './components/ExpenseSync';
import ReleaseNotice from './components/ReleaseNotice';
import UpdateBanner from './components/UpdateBanner';

function Guard({ children }) {
  const { user, loading, freshLogin, dismissWelcome } = useAuth();
  const loc = useLocation();
  if (loading) return <div className="splash"><div className="logo-orb"><Plane size={28} aria-hidden="true" /></div></div>;
  if (!user) return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  if (freshLogin) return <Welcome user={user} onDone={dismissWelcome} />;
  return <>{children}<ReleaseNotice key={user.uid} uid={user.uid} /><UpdateBanner /></>;
}

function DemoBanner() {
  const message = firebaseConfigured
    ? 'Local demo mode · data stays on this device · production uses Firebase'
    : 'Demo mode · data stays on this device · add Firebase config to go live';
  return <div className="demo-banner">{message}</div>;
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <ExpenseSync>
        {!firebaseBackendEnabled && <DemoBanner />}
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<Guard><Home /></Guard>} />
          <Route path="/trip/:id" element={<Guard><Trip /></Guard>} />
          <Route path="/join/:code" element={<Guard><Join /></Guard>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </ExpenseSync>
      </ToastProvider>
    </AuthProvider>
  );
}
