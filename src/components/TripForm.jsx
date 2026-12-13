import { useState } from 'react';
import { Plus, X, ImagePlus, Crop } from 'lucide-react';
import { CURRENCIES, THEMES, todayISO, tripBg } from '../lib/format';
import { calendarDate } from '../lib/calendar';
import { checkMemberLimit } from '../lib/permissions';
import CoverCropper from './CoverCropper';
import DatePicker from './DatePicker';

const EMOJIS = ['🏝️', '🏔️', '🏕️', '🌆', '🚗', '🏖️', '🗼', '🎉', '🛕', '🌋', '🚂', '🛳️', '🍻', '❄️'];

export default function TripForm({ initial, withFriends, onSubmit, submitLabel = 'Create trip' }) {
  const [t, setT] = useState(() => initial || {
    name: '', emoji: '🏝️', theme: 0, currency: 'INR', startDate: todayISO(), endDate: todayISO(), budget: ''
  });
  const [friends, setFriends] = useState([]);
  const [friend, setFriend] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [cropSrc, setCropSrc] = useState(null);
  const set = (k, v) => setT((p) => ({ ...p, [k]: v }));
  const startError = calendarDate(t.startDate) ? '' : 'Choose a start date.';
  const endError = !calendarDate(t.endDate) ? 'Choose an end date.'
    : !startError && t.endDate < t.startDate ? 'End date cannot be before start date.' : '';

  const closeCropper = () => {
    if (cropSrc?.startsWith('blob:')) URL.revokeObjectURL(cropSrc);
    setCropSrc(null);
  };

  const addFriend = () => {
    const n = friend.trim();
    if (n && !friends.includes(n)) setFriends([...friends, n]);
    setFriend('');
  };

  const submit = async (e) => {
    e.preventDefault();
    if (startError || endError) return;
    setBusy(true);
    setError('');
    try {
      const data = { ...t, name: t.name.trim(), budget: Number(t.budget) || 0 };
      const crew = friend.trim() ? [...friends, friend.trim()] : friends;
      if (withFriends) checkMemberLimit(crew.length + 1);
      await onSubmit(data, crew);
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="stack">
      {cropSrc ? (
        <CoverCropper src={cropSrc} trip={t} onCancel={closeCropper} onDone={(dataUrl) => { set('cover', dataUrl); closeCropper(); }} />
      ) : (
        <>
          <div className="trip-cover-editor" style={{ background: tripBg(t) }}>
            <span className="trip-emoji">{t.emoji}</span>
            <div className="trip-cover-actions">
              <label className="trip-cover-action">
                <ImagePlus size={16} /> {t.cover ? 'Change photo' : 'Add photo'}
                <input type="file" accept="image/*" className="visually-hidden" aria-label={t.cover ? 'Change cover photo' : 'Add cover photo'} onChange={(e) => {
                  const f = e.target.files[0];
                  if (f) setCropSrc(URL.createObjectURL(f));
                  e.target.value = '';
                }} />
              </label>
              {t.cover && <button type="button" className="trip-cover-action" onClick={() => setCropSrc(t.cover)} aria-label="Adjust cover photo"><Crop size={16} /></button>}
              {t.cover && <button type="button" className="trip-cover-action" onClick={() => set('cover', '')} aria-label="Remove cover photo"><X size={16} /></button>}
            </div>
          </div>
        </>
      )}
      <input className="input" placeholder="Trip name (e.g. Goa 2026 🔥)" value={t.name} onChange={(e) => set('name', e.target.value)} required maxLength={60} />
      <div className="emoji-row">
        {EMOJIS.map((em) => (
          <button type="button" key={em} className={`emoji-pick ${t.emoji === em ? 'on' : ''}`} onClick={() => set('emoji', em)}>{em}</button>
        ))}
      </div>
      <div className="theme-row">
        {THEMES.map((g, i) => (
          <button type="button" key={i} className={`theme-dot ${t.theme === i ? 'on' : ''}`} style={{ background: g }} onClick={() => set('theme', i)} aria-label={`Theme ${i + 1}`} />
        ))}
      </div>
      <div className="grid2">
        <DatePicker label="Starts" value={t.startDate} onChange={(value) => set('startDate', value)} required error={startError} />
        <DatePicker label="Ends" value={t.endDate} min={t.startDate} onChange={(value) => set('endDate', value)} required error={endError} />
      </div>
      <div className="grid2">
        <label className="field"><span>Currency</span>
          <select className="input" value={t.currency} onChange={(e) => set('currency', e.target.value)}>
            {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="field"><span>Budget (optional)</span><input className="input" type="number" inputMode="decimal" min="0" value={t.budget} onChange={(e) => set('budget', e.target.value)} placeholder="0" /></label>
      </div>

      {withFriends && (
        <div className="field">
          <span>Add your crew (they can join & claim their name later)</span>
          <div className="row gap">
            <input className="input" placeholder="Friend's name" value={friend} onChange={(e) => setFriend(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addFriend(); } }} />
            <button type="button" className="btn ghost" onClick={addFriend}><Plus size={18} /></button>
          </div>
          <div className="chips">
            {friends.map((f) => (
              <span className="chip on" key={f}>{f} <X size={14} onClick={() => setFriends(friends.filter((x) => x !== f))} /></span>
            ))}
          </div>
        </div>
      )}
      {error && <p className="error">{error}</p>}
      <button className="btn primary block" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
    </form>
  );
}
