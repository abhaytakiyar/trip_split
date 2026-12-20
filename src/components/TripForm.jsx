import { useState } from 'react';
import { Plus, X, ImagePlus, Crop } from 'lucide-react';
import { CURRENCIES, THEMES, prettyDate, todayISO, TRIP_CARD_HEIGHT } from '../lib/format';
import { calendarDate } from '../lib/calendar';
import { checkMemberLimit } from '../lib/permissions';
import CoverCropper from './CoverCropper';
import DatePicker from './DatePicker';
import { CustomSelect } from './ui';
import LocationPicker from '../explore/LocationPicker';
import { tripLocations } from '../explore/geo';

const EMOJIS = ['🏝️', '🏔️', '🏕️', '🌆', '🚗', '🏖️', '🗼', '🎉', '🛕', '🌋', '🚂', '🛳️', '🍻', '❄️'];

export default function TripForm({ initial, withFriends, canEditLocation = false, onSubmit, submitLabel = 'Create trip' }) {
  const [t, setT] = useState(() => initial ? { ...initial, ...('locations' in initial ? { locations: tripLocations(initial) } : {}) } : {
    name: '', emoji: '🏝️', theme: 0, currency: 'INR', startDate: todayISO(), endDate: '', endDateAuto: true, budget: ''
  });
  const [friends, setFriends] = useState([]);
  const [friend, setFriend] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [cropSrc, setCropSrc] = useState(null);
  const set = (k, v) => setT((p) => ({ ...p, [k]: v }));
  const startError = calendarDate(t.startDate) ? '' : 'Choose a start date.';
  const endError = t.endDate && !calendarDate(t.endDate) ? 'Choose a valid end date.'
    : t.endDate && !startError && t.endDate < t.startDate ? 'End date cannot be before start date.' : '';
  const previewDates = [t.startDate, t.endDate].filter(calendarDate).map((date) => prettyDate(date)).join(' – ');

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
      const data = {
        ...t,
        name: t.name.trim(),
        budget: Number(t.budget) || 0,
        endDate: t.endDate || '',
        endDateAuto: t.endDate ? false : true
      };
      const crew = friend.trim() ? [...friends, friend.trim()] : friends;
      if (withFriends) checkMemberLimit(crew.length + 1);
      await onSubmit(data, crew);
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="stack trip-form">
      {cropSrc ? (
        <CoverCropper src={cropSrc} trip={t} onCancel={closeCropper} onDone={(dataUrl) => { set('cover', dataUrl); closeCropper(); }} />
      ) : (
        <div className="trip-cover-editor">
          <div className="trip-form-heading"><span>Trip cover</span><small>Photo optional</small></div>
          <div className="trip-cover-preview" style={{ height: TRIP_CARD_HEIGHT, background: !t.cover ? THEMES[t.theme || 0] : undefined }}>
            {t.cover && <img src={t.cover} alt="Trip cover preview" />}
            <div className="trip-cover-preview-content" aria-hidden="true">
              <span className="trip-cover-preview-label">Dashboard preview</span>
              <div className="trip-cover-preview-title">
                <span className="trip-cover-preview-emoji">{t.emoji}</span>
                <div><strong>{t.name.trim() || 'Your next trip'}</strong>{previewDates && <small>{previewDates}</small>}</div>
              </div>
            </div>
          </div>
          <div className="trip-cover-actions">
            <label className="trip-cover-action">
              <ImagePlus size={16} /> {t.cover ? 'Change photo' : 'Add photo'}
              <input type="file" accept="image/*" className="visually-hidden" aria-label={t.cover ? 'Change cover photo' : 'Add cover photo'} onChange={(e) => {
                const f = e.target.files[0];
                if (f) setCropSrc(URL.createObjectURL(f));
                e.target.value = '';
              }} />
            </label>
            {t.cover && <button type="button" className="trip-cover-action" onClick={() => setCropSrc(t.cover)}><Crop size={16} /> Crop</button>}
            {t.cover && <button type="button" className="trip-cover-action" onClick={() => set('cover', '')}><X size={16} /> Remove</button>}
          </div>
        </div>
      )}
      <label className="field"><span>Trip name</span>
        <input className="input" placeholder="e.g. Goa 2026" value={t.name} onChange={(e) => set('name', e.target.value)} required maxLength={60} />
      </label>
      <div className="field">
        <span>Trip icon</span>
        <div className="emoji-row" role="group" aria-label="Trip icon">
          {EMOJIS.map((em) => (
            <button type="button" key={em} className={`emoji-pick ${t.emoji === em ? 'on' : ''}`} onClick={() => set('emoji', em)} aria-pressed={t.emoji === em}>{em}</button>
          ))}
        </div>
      </div>
      <div className="field">
        <span>Trip color</span>
        <div className="theme-row" role="group" aria-label="Trip color">
          {THEMES.map((g, i) => (
            <button type="button" key={i} className={`theme-dot ${t.theme === i ? 'on' : ''}`} onClick={() => set('theme', i)} aria-label={`Theme ${i + 1}`} aria-pressed={t.theme === i}><span style={{ background: g }} /></button>
          ))}
        </div>
      </div>
      <div className="grid2">
        <DatePicker label="Starts" value={t.startDate} onChange={(value) => set('startDate', value)} required error={startError} />
        <DatePicker label="Ends (optional)" value={t.endDate} min={t.startDate} onChange={(value) => set('endDate', value)} error={endError} />
      </div>
      <div className="grid2">
        <CustomSelect label="Currency" value={t.currency} onChange={(value) => set('currency', value)}
          options={CURRENCIES.map((currency) => ({ value: currency, label: currency }))} />
        <label className="field"><span>Budget (optional)</span><input className="input" type="number" inputMode="decimal" min="0" value={t.budget} onChange={(e) => set('budget', e.target.value)} placeholder="0" /></label>
      </div>
      {canEditLocation && <LocationPicker location={t} onChange={(values) => setT((previous) => ({ ...previous, ...values }))} />}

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
