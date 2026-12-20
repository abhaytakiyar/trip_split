import { HandCoins, Plane, Users, FileUp } from 'lucide-react';
import { AppFooter } from './ui';
import { haptic } from '../lib/format';

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'Good evening';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  if (h < 21) return 'Good evening';
  return 'Good evening';
}

export default function Welcome({ user, onDone }) {
  const first = (user.displayName || user.email || 'traveller').split(/[\s@]/)[0];
  const isNew = Boolean(user.metadata?.creationTime) && user.metadata.creationTime === user.metadata.lastSignInTime;

  return (
    <div className="welcome">
      <div className="welcome-body">
        <div className="welcome-brand"><span><Plane size={18} /></span> TripSplit</div>
        <p className="welcome-kicker">{isNew ? 'Welcome aboard' : 'Welcome back'} · {greeting()}</p>
        <h1 className="welcome-title">{isNew ? 'Welcome' : 'Good to see you'}, {first}</h1>
        <p className="welcome-note">Plan trips together and keep shared expenses clear, balanced, and easy to settle.</p>

        <div className="welcome-steps">
          <div><span><Users size={18} /></span><div><b>Create a trip</b><small>Invite your group with a code or link</small></div></div>
          <div><span><FileUp size={18} /></span><div><b>Track shared expenses</b><small>Add expenses or import a statement</small></div></div>
          <div><span><HandCoins size={18} /></span><div><b>Settle with clarity</b><small>See balances and payments in one place</small></div></div>
        </div>

        <button className="btn primary block welcome-cta" onClick={() => { haptic(20); onDone(); }}>
          Continue to your trips
        </button>
      </div>

      <AppFooter />
    </div>
  );
}
