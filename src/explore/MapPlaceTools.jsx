import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { updateItineraryDay, watchItinerary } from '../lib/db';
import { todayISO } from '../lib/format';
import { tripIsReadOnly, tripRole } from '../lib/permissions';
import { isoDate } from '../lib/tripDates';
import DatePicker from '../components/DatePicker';
import { CustomSelect, Sheet } from '../components/ui';
import { placeKey, tripLocations } from './geo';
import { directionsUrl, nearbyPlaces, routeBetweenStops } from './geoapify';
import PlaceCredit from './PlaceCredit';

const categories = [
  { value: 'catering', label: 'Food and drink' },
  { value: 'tourism.sights', label: 'Sights' },
  { value: 'accommodation', label: 'Accommodation' },
  { value: 'commercial', label: 'Shopping' }
];

export default function MapPlaceTools({ open, onClose, place, trip, route, onRoute }) {
  const { user } = useAuth();
  const [category, setCategory] = useState('catering');
  const [results, setResults] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef(null);
  const [day, setDay] = useState(() => isoDate(trip.startDate) || todayISO());
  const [days, setDays] = useState(null);
  const [itineraryError, setItineraryError] = useState('');
  const [saving, setSaving] = useState(false);
  const [stopKey, setStopKey] = useState(() => placeKey(place));
  const [mode, setMode] = useState('drive');
  const [routing, setRouting] = useState(false);
  const [routeError, setRouteError] = useState('');
  const routeRequest = useRef(null);
  const savedPlaces = tripLocations(trip);
  const stops = days?.[day] || [];
  const canEdit = Boolean(tripRole(trip, user.uid) && !tripIsReadOnly(trip));
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => () => routeRequest.current?.abort(), []);
  useEffect(() => watchItinerary(trip.id, (value) => { setDays(value); setItineraryError(''); },
    (error) => { setDays(null); setItineraryError(`Could not load itinerary: ${error.message}`); }), [trip.id]);
  useEffect(() => {
    if (days && route && JSON.stringify(days[route.day] || []) !== route.stopKey) onRoute(null);
  }, [days, route, onRoute]);

  const updateDay = async (next) => {
    setSaving(true); setItineraryError('');
    try {
      await updateItineraryDay(trip.id, day, stops, next);
      onRoute(null);
    } catch (error) { setItineraryError(error.message); }
    finally { setSaving(false); }
  };
  const addStop = () => {
    const item = savedPlaces.find((candidate) => placeKey(candidate) === stopKey);
    if (!item) { setItineraryError('Choose a saved place.'); return; }
    updateDay([...stops, { lat: item.lat, lng: item.lng, placeName: item.placeName || '' }]);
  };
  const moveStop = (index, offset) => {
    const next = [...stops];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    updateDay(next);
  };
  const showRoute = async () => {
    routeRequest.current?.abort();
    const controller = new AbortController();
    routeRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    setRouting(true); setRouteError('');
    try {
      const result = await routeBetweenStops(stops, mode, import.meta.env.VITE_GEOAPIFY_API_KEY, controller.signal);
      if (routeRequest.current === controller) {
        onRoute({ ...result, day, mode, stopKey: JSON.stringify(stops) });
        onClose();
      }
    } catch (error) {
      if (routeRequest.current === controller) setRouteError(error.name === 'AbortError' ? 'Route request timed out. Try again.' : error.message);
    } finally {
      clearTimeout(timeout);
      if (routeRequest.current === controller) setRouting(false);
    }
  };

  const search = async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 10000);
    setBusy(true); setMessage(''); setResults(null);
    try {
      const places = await nearbyPlaces(place, category, import.meta.env.VITE_GEOAPIFY_API_KEY, controller.signal);
      if (request.current === controller) setResults(places);
    } catch (error) {
      if (request.current === controller) setMessage(error.name === 'AbortError' ? 'Nearby search timed out. Try again.' : error.message);
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) setBusy(false);
    }
  };
  const close = () => {
    request.current?.abort();
    request.current = null;
    routeRequest.current?.abort();
    routeRequest.current = null;
    setBusy(false);
    setRouting(false);
    onClose();
  };
  return <Sheet open={open} onClose={close} title={place?.placeName || trip.name} tall>
    <div className="stack">
      {place && <>
        <a className="btn ghost" href={directionsUrl(place)} target="_blank" rel="noopener noreferrer">Directions in Google Maps</a>
        <p className="muted small">Directions open Google Maps and share this destination with Google.</p>
      </>}
      <h3>Day-wise itinerary</h3>
      <p className="muted small">All active trip members can organize saved places. Changes require a connection. Removed places remain in the itinerary until removed here.</p>
      <DatePicker label="Itinerary date" value={day} onChange={setDay} required />
      {days && Object.entries(days).some(([, entries]) => entries.length) && <div className="explore-itinerary-days" aria-label="Planned days">
        {Object.entries(days).filter(([, entries]) => entries.length).sort(([a], [b]) => a.localeCompare(b)).map(([date]) =>
          <button type="button" className={`btn ${date === day ? 'primary' : 'ghost'}`} key={date} onClick={() => setDay(date)}>{date}</button>)}
      </div>}
      {days === null && !itineraryError && <p role="status">Loading itinerary…</p>}
      {itineraryError && <p role="alert">{itineraryError}</p>}
      {days && <>
        {stops.length ? <ol className="explore-itinerary-stops">
          {stops.map((stop, index) => <li key={`${placeKey(stop)}-${index}`}>
            <span><strong>{index + 1}. {stop.placeName || 'Unnamed place'}</strong>
              {!savedPlaces.some((item) => placeKey(item) === placeKey(stop)) && <small className="muted">Removed from saved places</small>}</span>
            {canEdit && <span className="explore-itinerary-actions">
              <button type="button" aria-label={`Move stop ${index + 1} up`} disabled={saving || index === 0} onClick={() => moveStop(index, -1)}>↑</button>
              <button type="button" aria-label={`Move stop ${index + 1} down`} disabled={saving || index === stops.length - 1} onClick={() => moveStop(index, 1)}>↓</button>
              <button type="button" aria-label={`Remove stop ${index + 1}`} disabled={saving} onClick={() => updateDay(stops.filter((_, i) => i !== index))}>×</button>
            </span>}
          </li>)}
        </ol> : <p className="muted small">No stops planned for this day.</p>}
        {canEdit && savedPlaces.length > 0 && <>
          <CustomSelect label="Add a saved place" value={stopKey} options={savedPlaces.map((item) => ({ value: placeKey(item), label: item.placeName || 'Unnamed place' }))}
            onChange={setStopKey} disabled={saving} />
          <button type="button" className="btn ghost" disabled={saving || stops.length >= 20} onClick={addStop}>{saving ? 'Saving…' : 'Add stop'}</button>
          {stops.length >= 20 && <p className="muted small">A day can have at most 20 stops.</p>}
        </>}
        {!canEdit && <p className="muted small">This itinerary is read-only.</p>}
        {stops.length >= 2 && <>
          <CustomSelect label="Travel mode" value={mode} onChange={setMode} disabled={routing}
            options={[{ value: 'drive', label: 'Driving' }, { value: 'walk', label: 'Walking' }, { value: 'bicycle', label: 'Cycling' }]} />
          <p className="muted small">Showing a route shares these stop coordinates with Geoapify and uses the project's API quota.</p>
          <button type="button" className="btn ghost" disabled={routing || saving} onClick={showRoute}>{routing ? 'Calculating…' : 'Show route on map'}</button>
        </>}
      </>}
      {routeError && <p role="alert">{routeError}</p>}
      {route && <div className="stack">
        <p className="muted small">Route for {route.day}: {(route.distance / 1000).toFixed(1)} km · about {Math.ceil(route.time / 60)} min</p>
        <button type="button" className="btn ghost" onClick={() => onRoute(null)}>Clear route</button>
      </div>}
      {place && <><h3>Discover nearby</h3>
      <p className="muted small">Searching shares this place's coordinates with Geoapify and uses the project's API quota. Results are within 3 km.</p>
      <CustomSelect label="Category" value={category} options={categories} onChange={(value) => { setCategory(value); setResults(null); setMessage(''); }} disabled={busy} />
      <button type="button" className="btn primary" disabled={busy} onClick={search}>{busy ? 'Searching…' : 'Search nearby'}</button>
      {message && <p role="alert">{message}</p>}
      {results && (results.length ? <ul className="explore-place-results">
        {results.map((result, index) => <li key={`${result.lat}-${result.lng}-${index}`}>
          <strong>{result.name}</strong>{result.address && <small className="muted">{result.address}</small>}
          <a className="link" href={directionsUrl(result)} target="_blank" rel="noopener noreferrer">Directions in Google Maps</a>
        </li>)}
      </ul> : <p role="status">No nearby places found.</p>)}
      </>}
      <PlaceCredit />
    </div>
  </Sheet>;
}
