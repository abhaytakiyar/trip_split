import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { firebaseConfigured } from './firebase';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './components/ui';
import Welcome from './components/Welcome';
import Login from './pages/Login';
import Home from './pages/Home';
import Trip from './pages/Trip';
import Join from './pages/Join';

function Guard({ children }) {
  const { user, loading, freshLogin, dismissWelcome } = useAuth();
  const loc = useLocation();
  if (loading) return <div className="splash"><div className="logo-orb">✈️</div></div>;
  if (!user) return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  if (freshLogin) return <Welcome user={user} onDone={dismissWelcome} />;
  return children;
}

function DemoBanner() {
  return <div className="demo-banner">Demo mode · data stays on this device · add Firebase config to go live</div>;
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        {!firebaseConfigured && <DemoBanner />}
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<Guard><Home /></Guard>} />
          <Route path="/trip/:id" element={<Guard><Trip /></Guard>} />
          <Route path="/join/:code" element={<Guard><Join /></Guard>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </ToastProvider>
    </AuthProvider>
  );
}
