import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MapPin, X } from 'lucide-react';
import { CustomSelect } from '../components/ui';
import { MAX_LOCATIONS, placeSearchResults, TAGS, tripLocations } from './geo';
import PlaceCredit from './PlaceCredit';

export default function LocationPicker({ location, onChange }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [resultsPosition, setResultsPosition] = useState(null);
  const request = useRef(null);
  const searchTimer = useRef(null);
  const searchRow = useRef(null);
  const resultsMenu = useRef(null);
  const searchInput = useRef(null);
  const places = tripLocations(location);
  useEffect(() => () => { clearTimeout(searchTimer.current); request.current?.abort(); }, []);

  useLayoutEffect(() => {
    if (!results.length) return undefined;
    const positionResults = () => {
      const row = searchRow.current;
      if (!row) return;
      const rect = row.getBoundingClientRect();
      const body = row.closest('.sheet-body')?.getBoundingClientRect();
      const topEdge = Math.max(8, body?.top ?? 8);
      const bottomEdge = Math.min(window.innerHeight - 8, body?.bottom ?? window.innerHeight - 8);
      const below = bottomEdge - rect.bottom - 6;
      const above = rect.top - topEdge - 6;
      const estimatedHeight = Math.min(220, results.length * 52 + 10);
      const openBelow = below >= estimatedHeight || below >= above;
      setResultsPosition({
        left: rect.left, width: rect.width,
        maxHeight: Math.max(0, Math.min(220, openBelow ? below : above)),
        ...(openBelow ? { top: rect.bottom + 6 } : { bottom: window.innerHeight - rect.top + 6 }),
        visibility: rect.bottom <= topEdge || rect.top >= bottomEdge ? 'hidden' : 'visible'
      });
    };
    const closeOutside = (event) => {
      if (!searchRow.current?.contains(event.target) && !resultsMenu.current?.contains(event.target)) setResults([]);
    };
    const closeEscape = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setResults([]);
        searchInput.current?.focus();
      }
    };
    positionResults();
    window.addEventListener('resize', positionResults);
    window.addEventListener('scroll', positionResults, true);
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeEscape);
    return () => {
      window.removeEventListener('resize', positionResults);
      window.removeEventListener('scroll', positionResults, true);
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeEscape);
    };
  }, [results]);

  const cancelSearch = () => {
    clearTimeout(searchTimer.current);
    request.current?.abort();
    request.current = null;
    setBusy(false);
  };
  const search = async (term) => {
    if (!navigator.onLine) { setMessage('Go online to search for a place'); return; }
    if (!term.trim()) { setMessage('Enter a place to search.'); return; }
    if (!import.meta.env.VITE_GEOAPIFY_API_KEY?.trim()) {
      setMessage('Place search is unavailable right now. Please try again later.');
      return;
    }
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 8000);
    setBusy(true); setMessage(''); setResults([]);
    try {
      const url = new URL('https://api.geoapify.com/v1/geocode/autocomplete');
      url.searchParams.set('text', term.trim());
      url.searchParams.set('limit', '5');
      url.searchParams.set('apiKey', import.meta.env.VITE_GEOAPIFY_API_KEY.trim());
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error(`Search failed (${response.status}).`);
      const data = await response.json();
      if (request.current !== controller || controller.signal.aborted) return;
      const places = placeSearchResults(data);
      setResults(places);
      if (!places.length) setMessage('No places found.');
    } catch (error) {
      if (request.current === controller) {
        if (error.name !== 'AbortError') console.error('Place search failed:', error);
        setMessage(error.name === 'AbortError' ? 'Place search timed out. Try again.' : 'Could not search for places. Check your connection and try again.');
      }
    } finally { clearTimeout(timeout); if (request.current === controller) setBusy(false); }
  };
  const updateQuery = (value) => {
    cancelSearch();
    setQuery(value); setResults([]); setMessage('');
    if (value.trim().length >= 3) {
      if (!navigator.onLine) { setMessage('Go online to search for a place'); return; }
      searchTimer.current = setTimeout(() => search(value), 500);
    }
  };
  const updatePlaces = (next) => {
    const first = next[0];
    onChange({ locations: next, lat: first?.lat ?? null, lng: first?.lng ?? null, placeName: first?.placeName || '' });
  };

  return <div className="field">
    <span>Places (optional)</span>
    {places.length > 0 && <ul className="location-saved" aria-label="Saved places">
      {places.map((place, index) => <li key={`${place.lat}-${place.lng}-${place.placeName}-${index}`}>
        <span><MapPin size={16} aria-hidden="true" /> {place.placeName || 'Unnamed place'}</span>
        <button type="button" className="location-remove" aria-label={`Remove ${place.placeName || 'unnamed place'}`}
          onClick={() => updatePlaces(places.filter((_, itemIndex) => itemIndex !== index))}><X size={17} /></button>
      </li>)}
    </ul>}
    {places.length >= MAX_LOCATIONS ? <small className="muted">You can add up to {MAX_LOCATIONS} places.</small> : <>
    <small className="muted">Type at least 3 characters for suggestions. Your search is shared with another company to find places.</small>
    <div className="location-search" ref={searchRow}>
      <input className="input" ref={searchInput} aria-label="Search for a place" maxLength={100} value={query}
        onChange={(event) => updateQuery(event.target.value)} />
      <button type="button" className="btn ghost" disabled={busy}
        onClick={() => { clearTimeout(searchTimer.current); search(query); }}>{busy ? 'Searching…' : 'Find on map'}</button>
    </div>
    <small className="muted location-search-status" role="status">
      {message || (busy ? 'Searching places…' : '')}
    </small>
    {results.length > 0 && resultsPosition && searchRow.current && createPortal(
      <div className="location-results" ref={resultsMenu} role="group" aria-label="Place search results" style={resultsPosition}>
        {results.map((place, index) => {
          const [name, ...details] = place.name.split(', ');
          return <button type="button" key={`${place.lng}-${place.lat}-${index}`}
            onClick={() => {
              cancelSearch();
              if (places.some((saved) => saved.lat === place.lat && saved.lng === place.lng && saved.placeName === place.name)) {
                setMessage('This place has already been added.');
              } else {
                updatePlaces([...places, { lat: place.lat, lng: place.lng, placeName: place.name }]);
                setQuery(''); setMessage('Place added.');
              }
              setResults([]);
            }}>
            <MapPin size={16} aria-hidden="true" /><span><strong>{name}</strong>{details.length > 0 && <small>{details.join(', ')}</small>}</span>
          </button>;
        })}
        <PlaceCredit />
      </div>, searchRow.current.closest('[role="dialog"]') || document.body
    )}
    </>}
    <PlaceCredit />
    <CustomSelect label="Trip tag" value={location.tag || ''} onChange={(tag) => onChange({ tag })}
      options={[{ value: '', label: 'No tag' }, ...TAGS.map((tag) => ({ value: tag, label: tag }))]} />
  </div>;
}
