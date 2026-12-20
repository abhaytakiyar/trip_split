import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Plane } from 'lucide-react';
import { firebaseBackendEnabled, firebaseConfigured } from './firebase';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './components/ui';
import Welcome from './components/Welcome';
import ExpenseSync from './components/ExpenseSync';
import ReleaseNotice from './components/ReleaseNotice';
import UpdateBanner from './components/UpdateBanner';

const Login = lazy(() => import('./pages/Login'));
const Home = lazy(() => import('./pages/Home'));
const Trip = lazy(() => import('./pages/Trip'));
const Join = lazy(() => import('./pages/Join'));
const ExploreMap = lazy(() => import('./explore/ExploreMap'));

function RouteFallback() {
  return <div className="splash" role="status" aria-label="Loading"><div className="logo-orb"><Plane size={28} aria-hidden="true" /></div></div>;
}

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
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/" element={<Guard><Home /></Guard>} />
            <Route path="/trip/:id" element={<Guard><Trip /></Guard>} />
            <Route path="/explore" element={<Guard><ExploreMap /></Guard>} />
            <Route path="/join/:code" element={<Guard><Join /></Guard>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        </ExpenseSync>
      </ToastProvider>
    </AuthProvider>
  );
}
