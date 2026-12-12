import { useState } from 'react';
import { Plus, X, ImagePlus, Crop } from 'lucide-react';
import { CURRENCIES, THEMES, todayISO, tripBg, prettyDate } from '../lib/format';
import CoverCropper from './CoverCropper';

const EMOJIS = ['🏝️', '🏔️', '🏕️', '🌆', '🚗', '🏖️', '🗼', '🎉', '🛕', '🌋', '🚂', '🛳️', '🍻', '❄️'];

export default function TripForm({ initial, withFriends, onSubmit, submitLabel = 'Create trip' }) {
  const [t, setT] = useState(() => initial || {
    name: '', emoji: '🏝️', theme: 0, currency: 'INR', startDate: todayISO(), endDate: todayISO(), budget: ''
  });
  const [friends, setFriends] = useState([]);
  const [friend, setFriend] = useState('');
  const [busy, setBusy] = useState(false);
  const [cropSrc, setCropSrc] = useState(null);
  const set = (k, v) => setT((p) => ({ ...p, [k]: v }));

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
    setBusy(true);
    try {
      const data = { ...t, name: t.name.trim(), budget: Number(t.budget) || 0 };
      if (data.endDate < data.startDate) data.endDate = data.startDate;
      await onSubmit(data, friend.trim() ? [...friends, friend.trim()] : friends);
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="stack">
      {cropSrc ? (
        <CoverCropper src={cropSrc} trip={t} onCancel={closeCropper} onDone={(dataUrl) => { set('cover', dataUrl); closeCropper(); }} />
      ) : (
        <>
          <div className={`trip-preview ${t.cover ? 'with-cover' : ''}`} style={{ background: tripBg(t) }}>
            {t.cover ? (
              <div className="crop-overlay static">
                <div className="crop-hero-title">
                  <span className="trip-emoji big">{t.emoji}</span>
                  <div><h1>{t.name || 'Your epic trip'}</h1><p>{prettyDate(t.startDate)} – {prettyDate(t.endDate)}</p></div>
                </div>
              </div>
            ) : (
              <><span className="trip-emoji">{t.emoji}</span><strong>{t.name || 'Your epic trip'}</strong></>
            )}
          </div>
          <div className="row gap">
            <label className="btn ghost block">
              <ImagePlus size={18} /> {t.cover ? 'New photo' : 'Add cover photo'}
              <input type="file" accept="image/*" className="visually-hidden" onChange={(e) => {
                const f = e.target.files[0];
                if (f) setCropSrc(URL.createObjectURL(f));
                e.target.value = '';
              }} />
            </label>
            {t.cover && <button type="button" className="btn ghost" onClick={() => setCropSrc(t.cover)}><Crop size={18} /> Adjust</button>}
            {t.cover && <button type="button" className="btn danger" onClick={() => set('cover', '')} aria-label="Remove cover"><X size={18} /></button>}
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
        <label className="field"><span>Starts</span><input className="input" type="date" value={t.startDate} onChange={(e) => set('startDate', e.target.value)} required /></label>
        <label className="field"><span>Ends</span><input className="input" type="date" value={t.endDate} min={t.startDate} onChange={(e) => set('endDate', e.target.value)} required /></label>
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
      <button className="btn primary block" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
    </form>
  );
}
