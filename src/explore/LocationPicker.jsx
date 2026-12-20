import { useEffect, useRef, useState } from 'react';
import { CustomSelect } from '../components/ui';
import { hasLocation, TAGS } from './geo';

export default function LocationPicker({ location, onChange }) {
  const [query, setQuery] = useState(location.placeName || '');
  const [results, setResults] = useState([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);

  const search = async () => {
    if (!navigator.onLine) { setMessage('Go online to search for a place'); return; }
    if (!query.trim()) { setMessage('Enter a place to search.'); return; }
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true); setMessage(''); setResults([]);
    try {
      const url = new URL('https://photon.komoot.io/api/');
      url.searchParams.set('q', query.trim());
      url.searchParams.set('limit', '5');
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error(`Search failed (${response.status}).`);
      const data = await response.json();
      const places = (Array.isArray(data.features) ? data.features : []).map((feature) => {
        const [lng, lat] = feature.geometry?.coordinates || [];
        const p = feature.properties || {};
        const name = [...new Set([p.name, p.city, p.state, p.country].filter(Boolean))].join(', ').slice(0, 100);
        return { name, lat, lng };
      }).filter((place) => place.name && hasLocation(place)).slice(0, 5);
      setResults(places);
      if (!places.length) setMessage('No places found.');
    } catch (error) {
      if (error.name !== 'AbortError') setMessage(`Could not search: ${error.message}`);
    } finally { if (request.current === controller) setBusy(false); }
  };

  return <div className="field">
    <span>Location (optional)</span>
    <small className="muted">Place searches are sent to Photon.</small>
    <div className="row gap">
      <input className="input" aria-label="Search for a place" maxLength={100} value={query}
        onChange={(event) => { request.current?.abort(); setBusy(false); setQuery(event.target.value); setResults([]); setMessage(''); }} />
      <button type="button" className="btn ghost" disabled={busy} onClick={search}>{busy ? 'Searching…' : 'Find on map'}</button>
    </div>
    {message && <small className="muted" role="status">{message}</small>}
    {results.length > 0 && <div className="stack" aria-label="Place search results">
      {results.map((place, index) => <button type="button" className="btn ghost" key={`${place.lng}-${place.lat}-${index}`}
        onClick={() => { onChange({ lat: place.lat, lng: place.lng, placeName: place.name }); setQuery(place.name); setResults([]); }}>
        {place.name}
      </button>)}
    </div>}
    {hasLocation(location) && <small className="muted">Selected: {location.placeName || 'Unnamed location'}</small>}
    <CustomSelect label="Trip tag" value={location.tag || ''} onChange={(tag) => onChange({ tag })}
      options={[{ value: '', label: 'No tag' }, ...TAGS.map((tag) => ({ value: tag, label: tag }))]} />
    {(hasLocation(location) || location.placeName || location.tag) && <button type="button" className="btn ghost"
      onClick={() => { request.current?.abort(); setBusy(false); onChange({ lat: null, lng: null, placeName: '', tag: '' }); setQuery(''); setResults([]); setMessage(''); }}>
      Remove location
    </button>}
  </div>;
}
