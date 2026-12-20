import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { joinTrip, lookupCode } from '../lib/db';
import { tripBg, prettyDate } from '../lib/format';
import { Avatar, AppFooter } from '../components/ui';
import { effectiveEndDate } from '../lib/tripDates';

export default function Join() {
  return <PrivateJoin />;
}

function PrivateJoin() {
  const { code } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const [trip, setTrip] = useState(undefined);
  const [claim, setClaim] = useState('new');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    lookupCode(code).then((t) => {
      if (t?.memberUids.includes(user.uid)) nav(`/trip/${t.id}`, { replace: true });
      else setTrip(t);
    }).catch((error) => { setErr(error.message); setTrip(null); });
  }, [code, user.uid, nav]);

  if (trip === undefined) return <div className="splash"><div className="logo-orb">🎟️</div></div>;
  if (trip === null) return (
    <div className="page center">
      <div className="card glass stack">
        <h2>Code not found 😕</h2>
        <p className="muted">{err || 'Ask your friend for a valid invite link.'}</p>
        <button className="btn primary" onClick={() => nav('/')}>Go home</button>
      </div>
      <AppFooter />
    </div>
  );

  const unclaimed = trip.members.filter((m) => !m.uid);

  const join = async () => {
    setBusy(true); setErr('');
    try {
      await joinTrip(trip.id, user, claim === 'new' ? null : claim);
      nav(`/trip/${trip.id}`, { replace: true });
    } catch (e) { setErr(e.message); setBusy(false); }
  };

  return (
    <div className="page">
      <div className="join-hero" style={{ background: tripBg(trip) }}>
        <span className="trip-emoji big">{trip.emoji}</span>
        <h1>{trip.name}</h1>
        <p>{prettyDate(trip.startDate)} – {prettyDate(effectiveEndDate(trip))} · {trip.members.length} travellers</p>
        <div className="avatar-stack">{trip.members.map((m) => <Avatar key={m.id} member={m} size={34} />)}</div>
      </div>
      <div className="card glass stack">
        <h3>Who are you?</h3>
        {unclaimed.map((m) => (
          <button key={m.id} className={`select-row ${claim === m.id ? 'on' : ''}`} onClick={() => setClaim(m.id)}>
            <Avatar member={m} size={32} /> I'm {m.name}
          </button>
        ))}
        <button className={`select-row ${claim === 'new' ? 'on' : ''}`} onClick={() => setClaim('new')}>
          <Avatar member={{ id: user.uid, name: user.displayName || user.email, photo: user.photoURL }} size={32} />
          {unclaimed.length ? 'Someone new — add me' : `Join as ${user.displayName || user.email}`}
        </button>
        <button className="btn primary block" disabled={busy} onClick={join}>{busy ? 'Joining…' : 'Join the trip 🚀'}</button>
        {err && <p className="error">{err}</p>}
      </div>
      <AppFooter />
    </div>
  );
}
