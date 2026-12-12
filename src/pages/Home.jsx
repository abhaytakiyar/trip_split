import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogOut, Plus, Ticket, Calendar, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { createTrip, watchMyTrips } from '../lib/db';
import { tripBg, prettyDate, daysBetween, todayISO, haptic } from '../lib/format';
import { Sheet, Empty, useToast, Avatar, ThemeToggle, VersionTag, AppFooter } from '../components/ui';
import TripForm from '../components/TripForm';

function tripStatus(t) {
  const today = todayISO();
  if (today < t.startDate) {
    const d = daysBetween(today, t.startDate);
    return { label: d === 1 ? 'Tomorrow!' : `In ${d} days`, cls: 'soon' };
  }
  if (today > t.endDate) return { label: 'Completed', cls: 'done' };
  return { label: `Day ${daysBetween(t.startDate, today) + 1} · Live`, cls: 'live' };
}

export default function Home() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [trips, setTrips] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [code, setCode] = useState('');

  useEffect(() => watchMyTrips(user.uid, setTrips), [user.uid]);

  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const first = (user.displayName || user.email || '').split(/[\s@]/)[0];

  return (
    <div className="page home">
      <header className="top">
        <div>
          <p className="muted small">{greet},</p>
          <h1 className="hello">{first} 👋</h1>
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
        {trips?.map((t, i) => {
          const s = tripStatus(t);
          return (
            <Link to={`/trip/${t.id}`} key={t.id} className="trip-card" style={{ background: tripBg(t), animationDelay: `${i * 60}ms` }}>
              <div className="trip-card-top">
                <span className="trip-emoji">{t.emoji}</span>
                <span className={`status ${s.cls}`}>{s.label}</span>
              </div>
              <h3>{t.name}</h3>
              <div className="trip-meta">
                <span><Calendar size={14} /> {prettyDate(t.startDate)} – {prettyDate(t.endDate)}</span>
                <span><Users size={14} /> {t.members.length}</span>
              </div>
              <div className="avatar-stack">
                {t.members.slice(0, 5).map((m) => <Avatar key={m.id} member={m} size={28} />)}
                {t.members.length > 5 && <span className="avatar more">+{t.members.length - 5}</span>}
              </div>
            </Link>
          );
        })}
      </div>

      <AppFooter />

      <Sheet open={sheet === 'new'} onClose={() => setSheet(null)} title="New trip ✨" tall>
        <TripForm withFriends onSubmit={async (data, friends) => {
          const id = await createTrip(user, data, friends);
          toast('Trip created 🎉');
          nav(`/trip/${id}`);
        }} />
      </Sheet>

      <Sheet open={sheet === 'join'} onClose={() => setSheet(null)} title="Join a trip 🎟️">
        <form className="stack" onSubmit={(e) => { e.preventDefault(); if (code.trim()) nav(`/join/${code.trim().toUpperCase()}`); }}>
          <p className="muted">Ask a friend for the 6-letter trip code, or open their invite link.</p>
          <input className="input code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={6} placeholder="ABC123" autoCapitalize="characters" />
          <button className="btn primary block">Find trip</button>
        </form>
      </Sheet>
    </div>
  );
}
