import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Layers, LocateFixed, Search, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { watchMyTrips } from '../lib/db';
import { prettyDate } from '../lib/format';
import { effectiveEndDate } from '../lib/tripDates';
import { demoLocations, hasLocation, mapPreviewPadding, searchTrips, TAGS, TAG_COLORS, tripFeatures, tripPlaceEntries } from './geo';
import { MAP_STYLES } from './mapStyles';
import { dismissMapHint, mapStateKey, readMapHint, readMapState, saveMapState } from './persist';
import PlaceCredit from './PlaceCredit';
import 'maplibre-gl/dist/maplibre-gl.css';
import './explore.css';

const emptyData = { type: 'FeatureCollection', features: [] };
const storage = () => window.localStorage;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const duration = () => reducedMotion() ? 0 : 700;

function addTripLayers(map, data, selected, position, style) {
  if (!map.getSource('trips')) {
    const satellite = style === 'Satellite';
    map.addSource('trips', { type: 'geojson', data, cluster: true, clusterRadius: 50, clusterMaxZoom: 14, promoteId: 'id' });
    map.addLayer({ id: 'clusters', type: 'circle', source: 'trips', filter: ['has', 'point_count'],
      paint: { 'circle-color': '#6b61be', 'circle-radius': ['step', ['get', 'point_count'], 18, 10, 23, 50, 29], 'circle-stroke-width': 2, 'circle-stroke-color': '#fff' } });
    map.addLayer({ id: 'cluster-count', type: 'symbol', source: 'trips', filter: ['has', 'point_count'],
      layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Regular'], 'text-size': 12 }, paint: { 'text-color': '#ffffff' } });
    map.addLayer({ id: 'trip-pins', type: 'circle', source: 'trips', filter: ['!', ['has', 'point_count']],
      paint: { 'circle-radius': 9, 'circle-color': ['get', 'color'], 'circle-stroke-width': 2, 'circle-stroke-color': '#fff' } });
    map.addLayer({ id: 'trip-labels', type: 'symbol', source: 'trips', filter: ['!', ['has', 'point_count']],
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': satellite ? 14 : 12, 'text-anchor': 'top',
        'text-offset': [0, 1.1], 'text-max-width': 10 },
      paint: { 'text-color': satellite ? '#ffffff' : '#17202a', 'text-halo-color': satellite ? '#111111' : '#ffffff', 'text-halo-width': satellite ? 2.5 : 1.5 } });
    map.addLayer({ id: 'selected-pin', type: 'circle', source: 'trips',
      filter: ['all', ['!', ['has', 'point_count']], ['==', ['get', 'id'], selected || '']],
      paint: { 'circle-radius': 14, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-width': 3, 'circle-stroke-color': '#f3c66e' } });
  }
  map.getSource('trips').setData(data);
  map.setFilter('selected-pin', ['all', ['!', ['has', 'point_count']], ['==', ['get', 'id'], selected || '']]);
  const userData = position ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: position } }] } : emptyData;
  if (!map.getSource('my-location')) {
    map.addSource('my-location', { type: 'geojson', data: userData });
    map.addLayer({ id: 'my-location', type: 'circle', source: 'my-location',
      paint: { 'circle-radius': 7, 'circle-color': '#2789ee', 'circle-stroke-width': 3, 'circle-stroke-color': '#ffffff' } });
  } else map.getSource('my-location').setData(userData);
}

export default function ExploreMap() {
  const { user, demo } = useAuth();
  const key = mapStateKey(user.uid, demo);
  const [saved] = useState(() => typeof window === 'undefined'
    ? { scope: 'all', tag: 'All', style: 'Standard', center: null, zoom: 2 } : readMapState(storage, key));
  const [scope, setScope] = useState(saved.scope);
  const [tag, setTag] = useState(saved.tag);
  const [style, setStyle] = useState(saved.style);
  const [trips, setTrips] = useState(null);
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && !navigator.onLine);
  const [mapReady, setMapReady] = useState(false);
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [layersOpen, setLayersOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [hintVisible, setHintVisible] = useState(() => typeof window !== 'undefined' && readMapHint(storage, key));
  const [moreTags, setMoreTags] = useState(false);
  const [message, setMessage] = useState('');
  const mapContainer = useRef(null);
  const filtersRef = useRef(null);
  const previewRef = useRef(null);
  const mapRef = useRef(null);
  const layersTrigger = useRef(null);
  const chipsRef = useRef(null);
  const messageTimer = useRef(null);
  const persistTimer = useRef(null);
  const pendingFit = useRef(!saved.center);
  const selectionZoom = useRef(null);
  const mapStyle = useRef(style);
  const current = useRef({ data: emptyData, selectedId: null, position: null, scope, tag, style, center: saved.center || [78, 20], zoom: saved.zoom });
  const available = useMemo(() => demoLocations(trips || [], demo).filter((trip) => trip.memberUids?.includes(user.uid)), [trips, demo, user.uid]);
  const located = useMemo(() => available.filter(hasLocation), [available]);
  const scoped = useMemo(() => available.filter((trip) => (scope === 'all' || trip.ownerId === user.uid) && (tag === 'All' || trip.tag === tag)),
    [available, scope, tag, user.uid]);
  const filtered = useMemo(() => scoped.filter(hasLocation), [scoped]);
  const matches = useMemo(() => searchTrips(scoped, query), [scoped, query]);
  const entries = useMemo(() => tripPlaceEntries(scoped), [scoped]);
  const selected = entries.find((entry) => entry.id === selectedId);
  const data = useMemo(() => tripFeatures(filtered), [filtered]);

  const hideHint = () => { setHintVisible(false); dismissMapHint(storage, key); };
  const updateMoreTags = () => {
    const chips = chipsRef.current;
    if (chips) setMoreTags(chips.scrollLeft + chips.clientWidth < chips.scrollWidth - 1);
  };
  const save = () => {
    clearTimeout(persistTimer.current);
    persistTimer.current = setTimeout(() => {
      const { scope: nextScope, tag: nextTag, style: nextStyle, center, zoom } = current.current;
      saveMapState(storage, key, { scope: nextScope, tag: nextTag, style: nextStyle, center, zoom });
    }, 400);
  };
  useEffect(() => {
    setTrips(null); setError('');
    return watchMyTrips(user.uid, (items) => { setTrips(items); setError(''); }, (err) => setError(`Could not load trips: ${err.message}`));
  }, [user.uid]);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener('online', update); window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  useEffect(() => {
    updateMoreTags();
    window.addEventListener('resize', updateMoreTags);
    return () => window.removeEventListener('resize', updateMoreTags);
  }, []);
  useEffect(() => {
    let active = true;
    let map;
    const start = async () => {
      try {
        const [maplibre, worker] = await Promise.all([
          import('maplibre-gl'),
          import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url')
        ]);
        if (!active) return;
        maplibre.setWorkerUrl(worker.default);
        map = new maplibre.Map({ container: mapContainer.current, style: MAP_STYLES[saved.style], center: saved.center || [78, 20], zoom: saved.zoom, attributionControl: false });
        mapRef.current = map;
        map.addControl(new maplibre.NavigationControl({ showCompass: false }), 'bottom-right');
        map.addControl(new maplibre.AttributionControl({ compact: true }), 'bottom-left');
        map.on('style.load', () => {
          addTripLayers(map, current.current.data, current.current.selectedId, current.current.position, current.current.style);
          setMapUnavailable(false);
          setMapReady(true);
        });
        map.on('error', (event) => {
          console.error('Map error:', event.error);
          if (!map.isStyleLoaded()) setMapUnavailable(true);
        });
        map.on('moveend', () => {
          const center = map.getCenter().wrap();
          current.current.center = [center.lng, center.lat];
          current.current.zoom = map.getZoom();
          save();
        });
        map.on('click', async (event) => {
          setSearchOpen(false);
          if (!map.getLayer('trip-pins') || !map.getLayer('clusters')) return;
          const pin = map.queryRenderedFeatures(event.point, { layers: ['trip-pins', 'trip-labels'] })[0];
          if (pin) { selectionZoom.current = null; setSelectedId(pin.properties.id); hideHint(); return; }
          const cluster = map.queryRenderedFeatures(event.point, { layers: ['clusters'] })[0];
          if (cluster) {
            try {
              const zoom = await map.getSource('trips').getClusterExpansionZoom(cluster.properties.cluster_id);
              map.easeTo({ center: cluster.geometry.coordinates, zoom, duration: duration() });
            } catch (err) { console.error('Could not expand map cluster:', err); }
            return;
          }
          setSelectedId(null);
        });
        map.on('mousemove', (event) => {
          if (!map.getLayer('trip-pins') || !map.getLayer('clusters')) return;
          map.getCanvas().style.cursor = map.queryRenderedFeatures(event.point, { layers: ['trip-pins', 'trip-labels', 'clusters'] }).length ? 'pointer' : '';
        });
      } catch (err) {
        if (active) { console.error('Could not initialize map:', err); setMapUnavailable(true); }
      }
    };
    start();
    return () => { active = false; clearTimeout(persistTimer.current); clearTimeout(messageTimer.current); map?.remove(); mapRef.current = null; };
  }, []);
  useEffect(() => {
    current.current = { ...current.current, data, selectedId, scope, tag, style };
    const map = mapRef.current;
    if (map?.isStyleLoaded() && map.getSource('trips')) {
      addTripLayers(map, data, selectedId, current.current.position, style);
      if (pendingFit.current && trips !== null) {
        pendingFit.current = false;
        if (data.features.length === 1) map.flyTo({ center: data.features[0].geometry.coordinates, zoom: 11, duration: duration() });
        else if (data.features.length > 1) {
          const lngs = data.features.map((feature) => feature.geometry.coordinates[0]);
          const lats = data.features.map((feature) => feature.geometry.coordinates[1]);
          map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]],
            { padding: { top: 200, bottom: 220, left: 50, right: 80 }, duration: duration(), maxZoom: 11 });
        }
      }
    }
    save();
  }, [data, selectedId, scope, tag, style, mapReady, trips]);
  useLayoutEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return undefined;
    const updatePadding = () => {
      const filters = filtersRef.current;
      const preview = previewRef.current;
      const height = mapContainer.current?.clientHeight || 0;
      const padding = filters && preview && selected?.place
        ? mapPreviewPadding(height, filters.offsetTop + filters.offsetHeight, preview.offsetTop)
        : { top: 0, bottom: 0, left: 0, right: 0 };
      const currentPadding = map.getPadding();
      if (Object.keys(padding).some((side) => padding[side] !== currentPadding[side])) map.setPadding(padding);
    };
    updatePadding();
    if (selected?.place) {
      map.easeTo({ center: [selected.place.lng, selected.place.lat], zoom: selectionZoom.current ?? map.getZoom(), duration: duration() });
      selectionZoom.current = null;
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updatePadding);
    if (filtersRef.current) observer?.observe(filtersRef.current);
    if (previewRef.current) observer?.observe(previewRef.current);
    if (mapContainer.current) observer?.observe(mapContainer.current);
    window.addEventListener('resize', updatePadding);
    return () => { observer?.disconnect(); window.removeEventListener('resize', updatePadding); };
  }, [selectedId, selected?.place?.lat, selected?.place?.lng, mapReady]);
  useEffect(() => {
    const map = mapRef.current;
    if (map && mapStyle.current !== style) {
      mapStyle.current = style;
      setMapReady(false);
      map.setStyle(MAP_STYLES[style]);
    }
  }, [style, mapReady]);
  useEffect(() => {
    const escape = (event) => {
      if (event.key !== 'Escape') return;
      if (layersOpen) { setLayersOpen(false); layersTrigger.current?.focus(); }
      else if (searchOpen && query.trim()) setSearchOpen(false);
      else if (selectedId) setSelectedId(null);
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [layersOpen, searchOpen, query, selectedId]);
  const changeFilter = (setter, value) => { pendingFit.current = true; setSelectedId(null); setter(value); };
  const selectTrip = ({ id, place }) => {
    selectionZoom.current = place ? 11 : null;
    if (id === selectedId && place && mapRef.current) {
      mapRef.current.easeTo({ center: [place.lng, place.lat], zoom: 11, duration: duration() });
      selectionZoom.current = null;
    }
    setSelectedId(id);
    setSearchOpen(false);
    hideHint();
  };
  const notify = (text) => { setMessage(text); clearTimeout(messageTimer.current); messageTimer.current = setTimeout(() => setMessage(''), 3000); };
  const locate = () => {
    if (!window.isSecureContext || !navigator.geolocation) { notify('Location requires a secure connection and browser support.'); return; }
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const position = [coords.longitude, coords.latitude];
      current.current.position = position;
      const map = mapRef.current;
      if (map?.isStyleLoaded() && map.getSource('trips')) {
        addTripLayers(map, current.current.data, current.current.selectedId, position, current.current.style);
        map.flyTo({ center: position, zoom: 12, duration: duration() });
      }
    }, (err) => notify(err.code === 1 ? 'Location permission denied.' : err.code === 3 ? 'Location request timed out.' : 'Location unavailable.'),
    { enableHighAccuracy: true, timeout: 8000 });
  };
  const empty = trips && !error && (!located.length
    ? `Add a location to a trip to see it here${available.length ? ` (${available.length} without a location)` : ''}`
    : !filtered.length ? scope === 'owned' && !located.some((trip) => trip.ownerId === user.uid)
      ? 'Trips you create will show up here' : `No ${tag === 'All' ? '' : `${tag} `}trips yet` : '');

  return <main className="explore" aria-label="Explore map">
    <div className="explore-canvas" ref={mapContainer} />
    <div className="explore-filters" ref={filtersRef}>
      <div className="explore-filter-header">
        <Link className="explore-back" to="/" aria-label="Back to trips"><ArrowLeft size={20} /></Link>
        <div className="explore-scope" role="group" aria-label="Trip scope">
          <button type="button" className={scope === 'all' ? 'on' : ''} aria-pressed={scope === 'all'} onClick={() => changeFilter(setScope, 'all')}>All my trips</button>
          <button type="button" className={scope === 'owned' ? 'on' : ''} aria-pressed={scope === 'owned'} onClick={() => changeFilter(setScope, 'owned')}>Owned by me</button>
        </div>
      </div>
      <div className="explore-chip-row">
        <div className="explore-chips" ref={chipsRef} onScroll={updateMoreTags} role="group" aria-label="Filter by trip tag">
          {['All', ...TAGS].map((item) => <button type="button" key={item} className={item === tag ? 'on' : ''}
            aria-pressed={item === tag} onClick={() => changeFilter(setTag, item)}>{item}</button>)}
        </div>
        {moreTags && <span className="explore-chips-more" aria-hidden="true"><ChevronRight size={17} /></span>}
      </div>
      <div className="explore-search">
        <div className="input-icon">
          <Search size={18} aria-hidden="true" />
          <input className="input" type="search" aria-label="Search my trips" placeholder="Search my trips"
            value={query} onFocus={() => setSearchOpen(true)}
            onChange={(event) => { setQuery(event.target.value); setSearchOpen(true); }} />
        </div>
        {searchOpen && query.trim() && trips !== null && <div className="explore-search-results" aria-label="Trip search results">
          {matches.length ? matches.map((entry) => <button type="button" key={entry.id} onClick={() => selectTrip(entry)}>
            <strong>{entry.trip.name}</strong><small>{entry.place ? entry.place.placeName || 'Location set' : 'No location set'}</small>
          </button>) : <div role="status">No matching trips</div>}
          <PlaceCredit />
        </div>}
      </div>
    </div>
    <div className="explore-tools">
      <button type="button" ref={layersTrigger} aria-label="Map layers" aria-expanded={layersOpen} onClick={() => setLayersOpen(!layersOpen)}><Layers size={20} /></button>
      {layersOpen && <div className="explore-layer-menu" role="group" aria-label="Map style">
        {Object.keys(MAP_STYLES).map((name) => <button type="button" key={name} aria-pressed={style === name}
          className={style === name ? 'on' : ''} onClick={() => { setStyle(name); setLayersOpen(false); layersTrigger.current?.focus(); }}>{name}</button>)}
      </div>}
      <button type="button" aria-label="Locate me" onClick={locate}><LocateFixed size={20} /></button>
    </div>
    {(offline || mapUnavailable) && <div className="explore-offline" role="status">{offline ? 'Map needs a connection. Your trips are unchanged.' : 'Map could not load. Your trips are unchanged.'}</div>}
    {message && <div className="explore-message" role="status">{message}</div>}
    {error && <div className="explore-empty" role="alert">{error}</div>}
    {empty && <div className="explore-empty">{empty}</div>}
    {hintVisible && mapReady && !offline && !mapUnavailable && filtered.length > 0 && !selected && <div className="explore-hint">
      <span>Tap a trip pin to see its details</span>
      <button type="button" aria-label="Dismiss map tip" onClick={hideHint}><X size={16} /></button>
    </div>}
    {(offline || mapUnavailable) && filtered.length > 0 && <div className="explore-offline-list" aria-label="Trips with locations">
      {entries.filter((entry) => entry.place).map((entry) => <button type="button" key={entry.id} onClick={() => setSelectedId(entry.id)}>{entry.trip.name} · {entry.place.placeName || 'Location'}</button>)}
      <PlaceCredit />
    </div>}
    {selected && <div className="explore-card" ref={previewRef}>
      <button type="button" className="explore-card-close" aria-label="Close trip preview" onClick={() => setSelectedId(null)}><X size={18} /></button>
      <h2>{selected.trip.name}</h2>
      <div className="explore-card-place"><span>{selected.place?.placeName || (selected.place ? 'Unnamed location' : 'No location set')}</span>
        {selected.trip.tag && <span className="explore-tag" style={{ backgroundColor: TAG_COLORS[selected.trip.tag] || '#777' }}>{selected.trip.tag}</span>}</div>
      {selected.place?.placeName && <PlaceCredit />}
      <p>{prettyDate(selected.trip.startDate)} – {prettyDate(effectiveEndDate(selected.trip))} · {selected.trip.members?.length || 0} members</p>
      <Link className="btn primary" to={`/trip/${encodeURIComponent(selected.trip.id)}`}>Open trip</Link>
    </div>}
  </main>;
}
