import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { joinTrip, lookupCode, requestJoin, watchJoinRequest } from '../lib/db';
import { tripBg, prettyDate } from '../lib/format';
import { Avatar, AppFooter } from '../components/ui';
import { effectiveEndDate } from '../lib/tripDates';

export default function Join() {
  const { code } = useParams();
  const { demo } = useAuth();
  return !demo && code.length === 6 ? <ShortJoin code={code} /> : <PrivateJoin />;
}

function ShortJoin({ code }) {
  const { user } = useAuth();
  const nav = useNavigate();
  const [claimName, setClaimName] = useState('');
  const [tripId, setTripId] = useState(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!tripId) return undefined;
    return watchJoinRequest(tripId, user.uid, setStatus, (error) => setErr(error.message));
  }, [tripId, user.uid]);
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true); setErr('');
    try { setTripId(await requestJoin(code, user, claimName)); setStatus('pending'); }
    catch (error) { setErr(error.message); }
    finally { setBusy(false); }
  };
  return <div className="page center"><div className="card glass stack">
    <h2>Request to join</h2>
    {!tripId ? <form className="stack" onSubmit={submit}>
      <p className="muted">An owner or admin must approve code {code}. Your account name will be shown to them.</p>
      <label>Existing guest name (optional)
        <input className="input" value={claimName} onChange={(event) => setClaimName(event.target.value)} maxLength={40} />
      </label>
      <button className="btn primary" disabled={busy}>{busy ? 'Sending…' : 'Send request'}</button>
    </form> : <p>{status === 'approved' ? 'Your request was approved. Open the trip from home.'
      : status === 'rejected' ? 'Your request was rejected. Contact the trip owner.'
        : 'Request sent. Waiting for the owner or an admin to approve it.'}</p>}
    {err && <p className="error">{err}</p>}
    <button className="btn ghost" onClick={() => nav('/')}>Go home</button>
  </div><AppFooter /></div>;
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
