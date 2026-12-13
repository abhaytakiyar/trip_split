import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogOut, Plus, Ticket, Calendar, Users, MoreHorizontal, Share2, Pencil, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { createTrip, deleteTrip, ensureInvite, updateTrip, watchMyTrips } from '../lib/db';
import { tripBg, prettyDate, daysBetween, todayISO, haptic } from '../lib/format';
import { canManageTrip, tripIsReadOnly, tripRole } from '../lib/permissions';
import { shareTripInvite } from '../lib/shareTrip';
import { ActionConfirmation, Sheet, Empty, useToast, Avatar, ThemeToggle, VersionTag, AppFooter } from '../components/ui';
import TripForm from '../components/TripForm';
import ProfileSheet from '../components/ProfileSheet';

function tripStatus(t) {
  const today = todayISO();
  if (today < t.startDate) {
    const d = daysBetween(today, t.startDate);
    return { label: d === 1 ? 'Tomorrow!' : `In ${d} days`, cls: 'soon' };
  }
  if (today > t.endDate) return { label: 'Completed', cls: 'done' };
  return { label: `Day ${daysBetween(t.startDate, today) + 1} · Live`, cls: 'live' };
}

function TripCard({ trip, index, onActions }) {
  const timer = useRef(null);
  const press = useRef(null);
  const suppressClick = useRef(false);
  const actionButton = useRef(null);
  const status = tripStatus(trip);

  const cancelPress = () => {
    clearTimeout(timer.current);
    timer.current = null;
    press.current = null;
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  const startPress = (event) => {
    if (event.button !== 0 || event.isPrimary === false) return;
    cancelPress();
    suppressClick.current = false;
    press.current = { id: event.pointerId, x: event.clientX, y: event.clientY, type: event.pointerType };
    event.currentTarget.setPointerCapture(event.pointerId);
    timer.current = setTimeout(() => {
      if (!press.current) return;
      suppressClick.current = true;
      haptic(5);
      onActions(trip.id, actionButton.current, press.current.type === 'touch');
    }, 600);
  };
  const movePress = (event) => {
    if (press.current?.id === event.pointerId &&
      Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > 10) {
      suppressClick.current = true;
      cancelPress();
    }
  };
  const endPress = (event) => {
    if (press.current?.id === event.pointerId) cancelPress();
  };

  return (
    <div className="trip-card" style={{ background: tripBg(trip), animationDelay: `${index * 60}ms` }}>
      <Link to={`/trip/${trip.id}`} className="trip-card-link"
        onPointerDown={startPress} onPointerMove={movePress} onPointerUp={endPress} onPointerCancel={endPress}
        onClick={(event) => {
          if (suppressClick.current && event.detail !== 0) {
            event.preventDefault();
            suppressClick.current = false;
          }
        }}>
        <div className="trip-card-top">
          <span className="trip-emoji">{trip.emoji}</span>
          <span className={`status ${status.cls}`}>{status.label}</span>
        </div>
        <h3>{trip.name}</h3>
        <div className="trip-meta">
          <span><Calendar size={14} /> {prettyDate(trip.startDate)} – {prettyDate(trip.endDate)}</span>
          <span><Users size={14} /> {trip.members.length}</span>
        </div>
        <div className="avatar-stack">
          {trip.members.slice(0, 5).map((m) => <Avatar key={m.id} member={m} size={28} />)}
          {trip.members.length > 5 && <span className="avatar more">+{trip.members.length - 5}</span>}
        </div>
      </Link>
      <button ref={actionButton} type="button" className="icon-btn light trip-card-actions"
        aria-label={`Actions for ${trip.name}`} aria-haspopup="dialog" onClick={() => onActions(trip.id, actionButton.current)}>
        <MoreHorizontal size={20} />
      </button>
    </div>
  );
}

export default function Home() {
  const { user, logout, demo } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [trips, setTrips] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [code, setCode] = useState('');
  const [selectedTripId, setSelectedTripId] = useState(null);
  const [busyAction, setBusyAction] = useState(false);
  const actionTrigger = useRef(null);
  const profileTrigger = useRef(null);
  const openingTouch = useRef(false);

  useEffect(() => watchMyTrips(user.uid, setTrips), [user.uid]);
  useEffect(() => {
    if (sheet !== 'tripActions') return;
    const newPress = () => { openingTouch.current = false; };
    document.addEventListener('pointerdown', newPress, true);
    return () => document.removeEventListener('pointerdown', newPress, true);
  }, [sheet]);

  const selectedTrip = trips?.find((t) => t.id === selectedTripId);
  const role = tripIsReadOnly(selectedTrip) ? null : tripRole(selectedTrip, user.uid);
  const canManage = canManageTrip(role);
  const openActions = (id, trigger, fromTouch = false) => {
    actionTrigger.current = trigger;
    openingTouch.current = fromTouch;
    setSelectedTripId(id);
    setSheet('tripActions');
  };
  const closeActions = (event) => {
    // The opening touch can synthesize a click on the newly displayed backdrop.
    if (openingTouch.current && event?.currentTarget?.classList.contains('sheet-backdrop')) {
      openingTouch.current = false;
      return;
    }
    if (busyAction) return;
    openingTouch.current = false;
    setSheet(null);
    setSelectedTripId(null);
    actionTrigger.current?.focus();
  };
  const share = async () => {
    if (busyAction) return;
    if (!selectedTrip?.memberUids?.includes(user.uid)) return toast('Your trip access has changed', 'err');
    setBusyAction(true);
    try {
      const result = await shareTripInvite(await ensureInvite(selectedTrip));
      if (result === 'copied') toast('Invite copied 📋');
      setSheet(null);
      setSelectedTripId(null);
      actionTrigger.current?.focus();
    } catch (err) {
      if (err.name !== 'AbortError') toast(err.message, 'err');
    } finally { setBusyAction(false); }
  };
  const removeTrip = async () => {
    if (busyAction) return;
    if (role !== 'owner') {
      setSheet(null);
      return toast('Your trip permissions have changed', 'err');
    }
    setBusyAction(true);
    try {
      await deleteTrip(selectedTrip.id);
      setSheet(null);
      setSelectedTripId(null);
      toast('Trip deleted');
    } catch (err) {
      toast(err.message, 'err');
    } finally { setBusyAction(false); }
  };

  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const first = (user.displayName || user.email || '').split(/[\s@]/)[0];

  return (
    <div className="page home">
      <header className="top">
        <div>
          <p className="muted small">{greet},</p>
          <h1 className="hello">{first} 👋</h1>
          <button ref={profileTrigger} type="button" className="link small profile-link" onClick={() => setSheet('profile')}>View profile</button>
        </div>
        <div className="row gap">
          <VersionTag />
          <ThemeToggle />
          <button className="icon-btn" onClick={logout} aria-label="Sign out"><LogOut size={20} /></button>
        </div>
      </header>

      <div className="quick-row">
        <button className="quick" onClick={() => { haptic(); setSheet('new'); }}><Plus /> <span>New trip</span></button>
        <button className="quick alt" onClick={() => { haptic(); setSheet('join'); }}><Ticket /> <span>Join trip</span></button>
      </div>

      <h2 className="section-title">Your trips</h2>
      {trips === null && <div className="skeleton-list"><div /><div /></div>}
      {trips?.length === 0 && (
        <Empty emoji="🧳" title="No trips yet" text="Create a trip and invite your crew, or join one with a code."
          action={<button className="btn primary" onClick={() => setSheet('new')}><Plus size={18} /> Start a trip</button>} />
      )}
      <div className="trip-list">
        {trips?.map((trip, i) => <TripCard key={trip.id} trip={trip} index={i} onActions={openActions} />)}
      </div>

      <AppFooter />

      <ProfileSheet open={sheet === 'profile'} onClose={() => { setSheet(null); profileTrigger.current?.focus(); }} />

      <Sheet open={sheet === 'new'} onClose={() => setSheet(null)} title="New trip ✨" tall>
        <TripForm withFriends onSubmit={async (data, friends) => {
          const id = await createTrip(user, data, friends);
          toast('Trip created 🎉');
          nav(`/trip/${id}`);
        }} />
      </Sheet>

      <Sheet open={sheet === 'join'} onClose={() => setSheet(null)} title="Join a trip 🎟️">
        <form className="stack" onSubmit={(e) => { e.preventDefault(); if (code.trim()) nav(`/join/${code.trim().toUpperCase()}`); }}>
          <p className="muted">{demo ? 'Enter a local demo invite code.' : 'Enter a six-character code. The trip owner or an admin will approve your request.'}</p>
          <input className="input code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} minLength={6} maxLength={6} required placeholder="Invite code" autoCapitalize="characters" />
          <button className="btn primary block">Find trip</button>
        </form>
      </Sheet>

      <Sheet open={sheet === 'tripActions' && Boolean(selectedTrip)} onClose={closeActions} title={selectedTrip?.name || 'Trip actions'} autoFocusClose>
        <div className="stack">
          {tripIsReadOnly(selectedTrip) ? <p className="muted">This trip is read-only until its participants are reviewed.</p>
            : <button type="button" className="btn ghost block" disabled={busyAction} onClick={share}><Share2 size={18} /> Share trip</button>}
          {canManage && <button type="button" className="btn ghost block" disabled={busyAction} onClick={() => setSheet('editTrip')}><Pencil size={18} /> Edit trip</button>}
          {role === 'owner' && <button type="button" className="btn danger block" disabled={busyAction} onClick={() => setSheet('deleteTrip')}><Trash2 size={18} /> Delete trip</button>}
        </div>
      </Sheet>

      <Sheet open={sheet === 'editTrip' && Boolean(selectedTrip) && canManage} onClose={closeActions} title="Edit trip ✏️" tall>
        {selectedTrip && canManage && <TripForm
          initial={{ name: selectedTrip.name, emoji: selectedTrip.emoji, theme: selectedTrip.theme || 0, cover: selectedTrip.cover || '', currency: selectedTrip.currency, startDate: selectedTrip.startDate, endDate: selectedTrip.endDate, budget: selectedTrip.budget || '' }}
          submitLabel="Save changes" onSubmit={async (data) => {
            if (!canManageTrip(tripRole(selectedTrip, user.uid))) return toast('Your trip permissions have changed', 'err');
            setBusyAction(true);
            try {
              await updateTrip(selectedTrip.id, data);
              setSheet(null);
              setSelectedTripId(null);
              actionTrigger.current?.focus();
              toast('Trip updated ✅');
            } catch (err) { toast(err.message, 'err'); }
            finally { setBusyAction(false); }
          }} />}
      </Sheet>

      <Sheet open={sheet === 'deleteTrip' && Boolean(selectedTrip) && role === 'owner'} onClose={closeActions} title="Delete trip">
        {selectedTrip && role === 'owner' && <ActionConfirmation
          message={<>Delete <b>{selectedTrip.name}</b> for everyone?</>}
          detail="It will disappear from the app. Financial records will be retained, but you cannot restore it here."
          confirmLabel="Delete trip" busy={busyAction} onConfirm={removeTrip} onCancel={() => setSheet('tripActions')} />}
      </Sheet>
    </div>
  );
}
