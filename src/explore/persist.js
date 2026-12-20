import { TAGS } from './geo.js';

const STYLES = ['Standard', 'Satellite', 'Terrain'];
export const mapStateKey = (uid, demo) => `explore_map_state:${demo ? `demo:${uid}` : uid}`;

export function readMapState(storage, key) {
  try {
    const data = JSON.parse(storage().getItem(key) || '{}');
    const center = Array.isArray(data.center) && data.center.length === 2
      && data.center.every(Number.isFinite) && Math.abs(data.center[0]) <= 180 && Math.abs(data.center[1]) <= 90
      ? data.center : null;
    return {
      scope: ['all', 'owned'].includes(data.scope) ? data.scope : 'all',
      tag: ['All', ...TAGS].includes(data.tag) ? data.tag : 'All',
      style: STYLES.includes(data.style) ? data.style : 'Standard',
      center,
      zoom: center && Number.isFinite(data.zoom) && data.zoom >= 0 && data.zoom <= 22 ? data.zoom : 2
    };
  } catch (error) {
    console.warn('Could not read map preferences:', error);
    return { scope: 'all', tag: 'All', style: 'Standard', center: null, zoom: 2 };
  }
}

export function saveMapState(storage, key, state) {
  try { storage().setItem(key, JSON.stringify(state)); }
  catch (error) { console.warn('Could not save map preferences:', error); }
}

export function readMapHint(storage, key) {
  try { return storage().getItem(`${key}:hint_seen`) !== '1'; }
  catch (error) { console.warn('Could not read map hint:', error); return true; }
}

export function dismissMapHint(storage, key) {
  try { storage().setItem(`${key}:hint_seen`, '1'); }
  catch (error) { console.warn('Could not save map hint:', error); }
}
